"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import packageInfo from '../../package.json';

type SorterEntry = {
  id: string;
  name: string;
  imageUrl?: string;
  kakera?: string;
  claimRank?: string;
};

type SavedCollection = {
  id: string;
  name: string;
  rawInput: string;
  entries: SorterEntry[];
};

type PendingCollectionAction =
  | { kind: 'open-saved'; collectionId: string; name: string }
  | { kind: 'delete-saved'; collectionId: string; name: string }
  | { kind: 'load-pasted' };

declare global {
  interface Window {
    mudaeStore?: {
      loadCollections: () => Promise<SavedCollection[]>;
      saveCollections: (collections: SavedCollection[]) => Promise<void>;
    };
  }
}

const allowedImageHosts = new Set(['mudae.net', 'cdn.imgchest.com']);

function isSavedCollection(value: unknown): value is SavedCollection {
  if (!value || typeof value !== 'object') return false;
  const collection = value as Record<string, unknown>;
  if (
    typeof collection.id !== 'string'
    || typeof collection.name !== 'string'
    || typeof collection.rawInput !== 'string'
    || !Array.isArray(collection.entries)
  ) {
    return false;
  }

  return collection.entries.every((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return false;
    const savedEntry = entry as Record<string, unknown>;
    return typeof savedEntry.id === 'string'
      && typeof savedEntry.name === 'string'
      && (savedEntry.imageUrl === undefined || typeof savedEntry.imageUrl === 'string')
      && (savedEntry.kakera === undefined || typeof savedEntry.kakera === 'string')
      && (savedEntry.claimRank === undefined || typeof savedEntry.claimRank === 'string');
  });
}

async function loadSavedCollections(): Promise<SavedCollection[]> {
  if (window.mudaeStore) return window.mudaeStore.loadCollections();

  const stored = localStorage.getItem('mudae-saved-collections');
  if (!stored) return [];
  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isSavedCollection)) {
    throw new Error('Saved collection data is invalid.');
  }
  return parsed;
}

async function persistSavedCollections(collections: SavedCollection[]) {
  if (window.mudaeStore) {
    await window.mudaeStore.saveCollections(collections);
    return;
  }

  localStorage.setItem('mudae-saved-collections', JSON.stringify(collections));
}

function getTradeCommandNames(selectedIds: string[], collection: SorterEntry[]) {
  return selectedIds.flatMap((id) => {
    const card = collection.find((entry) => entry.id === id);
    if (!card || card.id.startsWith('custom-ka-') || card.id.startsWith('online-ka-')) return [];
    return [card.name];
  });
}

function TradeCommandControl({ names }: { names: string[] }) {
  const [command, setCommand] = useState('');
  const [copyLabel, setCopyLabel] = useState('Copy');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopyLabel('Copied');
    } catch {
      setCopyLabel('Failed');
    }
    window.setTimeout(() => setCopyLabel('Copy'), 1200);
  };

  return (
    <div className="mt-3 flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setCommand(names.join(' $ '))}
        disabled={names.length === 0}
        className="min-h-9 self-start rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Trade Command
      </button>
      {command && (
        <div className="flex min-w-0 gap-2">
          <input
            type="text"
            aria-label="Trade command"
            readOnly
            value={command}
            className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-9 rounded-lg border border-teal-500/40 bg-teal-400/10 px-3 py-1.5 text-xs font-semibold text-teal-200 hover:bg-teal-400/20"
          >
            {copyLabel}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MudaeSorterPage() {
  const [rawInput, setRawInput] = useState('');
  const [entries, setEntries] = useState<SorterEntry[]>([]);
  const [savedCollections, setSavedCollections] = useState<SavedCollection[]>([]);
  const [activeSavedCollectionId, setActiveSavedCollectionId] = useState<string | null>(null);
  const [isCollectionsMenuOpen, setIsCollectionsMenuOpen] = useState(false);
  const [isCollectionNameFormOpen, setIsCollectionNameFormOpen] = useState(false);
  const [collectionNameInput, setCollectionNameInput] = useState('');
  const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
  const [editingCollectionName, setEditingCollectionName] = useState('');
  const [pendingCollectionOverwriteId, setPendingCollectionOverwriteId] = useState<string | null>(null);
  const [pendingCollectionAction, setPendingCollectionAction] = useState<PendingCollectionAction | null>(null);
  const [isCollectionStoreReady, setIsCollectionStoreReady] = useState(false);
  const [collectionStoreError, setCollectionStoreError] = useState('');
  const [useCompactGrid, setUseCompactGrid] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [exportOutput, setExportOutput] = useState('');
  const [copyLabel, setCopyLabel] = useState('Copy');
  const [splitOutputs, setSplitOutputs] = useState<string[]>([]);
  const [splitCopyLabels, setSplitCopyLabels] = useState<string[]>([]);
  const [mmkrCopyLabel, setMmkrCopyLabel] = useState('Copy $mmkr-a+i-s');
  const [isDivorceMode, setIsDivorceMode] = useState(false);
  const [selectedForDivorce, setSelectedForDivorce] = useState<string[]>([]);
  const [removeDivorcedFromCollection, setRemoveDivorcedFromCollection] = useState(false);
  const [isTradeMode, setIsTradeMode] = useState(false);
  const [selectedForTrade, setSelectedForTrade] = useState<string[]>([]);

  // Trade Zone states
  const [activeTab, setActiveTab] = useState<'sorter' | 'trade' | 'online'>('sorter');
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [tradeInputA, setTradeInputA] = useState('');
  const [tradeInputB, setTradeInputB] = useState('');
  const [collectionA, setCollectionA] = useState<SorterEntry[]>([]);
  const [collectionB, setCollectionB] = useState<SorterEntry[]>([]);
  const [offeredCardIds, setOfferedCardIds] = useState<string[]>([]);
  const [requestedCardIds, setRequestedCardIds] = useState<string[]>([]);
  const [customKaA, setCustomKaA] = useState('');
  const [customKaB, setCustomKaB] = useState('');

  // Online Trade Zone states & refs
  const [onlineRoomCode, setOnlineRoomCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [onlineStatus, setOnlineStatus] = useState<'DISCONNECTED' | 'CREATING' | 'WAITING' | 'CONNECTING' | 'CONNECTED'>('DISCONNECTED');
  const [onlineRole, setOnlineRole] = useState<'HOST' | 'GUEST' | null>(null);
  const [onlineCopyCodeLabel, setOnlineCopyCodeLabel] = useState('Copy Code');

  const peerRef = useRef<unknown>(null);
  const connRef = useRef<unknown>(null);

  const [myOnlineCollection, setMyOnlineCollection] = useState<SorterEntry[]>([]);
  const [myOnlineSelectedIds, setMyOnlineSelectedIds] = useState<string[]>([]);
  const [myOnlineInput, setMyOnlineInput] = useState('');
  const [myCustomKa, setMyCustomKa] = useState('');

  const [partnerOnlineCollection, setPartnerOnlineCollection] = useState<SorterEntry[]>([]);
  const [partnerOnlineSelectedIds, setPartnerOnlineSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    let isCancelled = false;
    loadSavedCollections()
      .then((collections) => {
        if (!isCancelled) setSavedCollections(collections);
      })
      .catch((error: unknown) => {
        if (!isCancelled) {
          setCollectionStoreError(`Could not load saved collections: ${error instanceof Error ? error.message : String(error)}`);
        }
      })
      .finally(() => {
        if (!isCancelled) setIsCollectionStoreReady(true);
      });

    return () => {
      isCancelled = true;
    };
  }, []);

  const activeSavedCollection = savedCollections.find((collection) => collection.id === activeSavedCollectionId);
  const hasUnsavedCollection = activeSavedCollection
    ? JSON.stringify({ rawInput, entries }) !== JSON.stringify({
      rawInput: activeSavedCollection.rawInput,
      entries: activeSavedCollection.entries,
    })
    : Boolean(rawInput.trim() || entries.length);

  const handleAddCustomKaA = () => {
    const kaNum = parseInt(customKaA.replace(/,/g, ''), 10);
    if (isNaN(kaNum) || kaNum <= 0) return;
    const newEntry: SorterEntry = {
      id: `custom-ka-a-${Date.now()}-${Math.random()}`,
      name: `${kaNum.toLocaleString()} Kakera`,
      kakera: kaNum.toString(),
    };
    setCollectionA((prev) => [newEntry, ...prev]);
    setCustomKaA('');
  };

  const handleAddCustomKaB = () => {
    const kaNum = parseInt(customKaB.replace(/,/g, ''), 10);
    if (isNaN(kaNum) || kaNum <= 0) return;
    const newEntry: SorterEntry = {
      id: `custom-ka-b-${Date.now()}-${Math.random()}`,
      name: `${kaNum.toLocaleString()} Kakera`,
      kakera: kaNum.toString(),
    };
    setCollectionB((prev) => [newEntry, ...prev]);
    setCustomKaB('');
  };

  const myOnlineTotalKa = useMemo(() => {
    return myOnlineSelectedIds.reduce((sum, id) => {
      const card = myOnlineCollection.find((c) => c.id === id);
      const ka = card?.kakera ? parseInt(card.kakera.replace(/,/g, ''), 10) : 0;
      return sum + (isNaN(ka) ? 0 : ka);
    }, 0);
  }, [myOnlineSelectedIds, myOnlineCollection]);

  const partnerOnlineTotalKa = useMemo(() => {
    return partnerOnlineSelectedIds.reduce((sum, id) => {
      const card = partnerOnlineCollection.find((c) => c.id === id);
      const ka = card?.kakera ? parseInt(card.kakera.replace(/,/g, ''), 10) : 0;
      return sum + (isNaN(ka) ? 0 : ka);
    }, 0);
  }, [partnerOnlineSelectedIds, partnerOnlineCollection]);

  const onlineKaDiff = myOnlineTotalKa - partnerOnlineTotalKa;

  const onlineMyDiffText = onlineKaDiff !== 0
    ? `(${onlineKaDiff > 0 ? `+${onlineKaDiff.toLocaleString()}` : onlineKaDiff.toLocaleString()} ka)`
    : '(Even)';
  const onlineMyDiffColor = onlineKaDiff > 0 ? 'text-emerald-400' : onlineKaDiff < 0 ? 'text-rose-400' : 'text-slate-400';

  const onlinePartnerDiffText = onlineKaDiff !== 0
    ? `(${onlineKaDiff > 0 ? `-${onlineKaDiff.toLocaleString()}` : `+${Math.abs(onlineKaDiff).toLocaleString()}`} ka)`
    : '(Even)';
  const onlinePartnerDiffColor = onlineKaDiff < 0 ? 'text-emerald-400' : onlineKaDiff > 0 ? 'text-rose-400' : 'text-slate-400';

  const [onlineDisconnectNotice, setOnlineDisconnectNotice] = useState<string | null>(null);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const broadcastMyState = (collection: SorterEntry[], selectedIds: string[]) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conn = connRef.current as any;
    if (conn && conn.open) {
      conn.send({
        type: 'SYNC_STATE',
        collection,
        selectedIds,
      });
    }
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const setupConnection = (conn: any) => {
    connRef.current = conn;

    conn.on('open', () => {
      setOnlineStatus('CONNECTED');
      setOnlineDisconnectNotice(null);
      conn.send({
        type: 'SYNC_STATE',
        collection: myOnlineCollection,
        selectedIds: myOnlineSelectedIds,
      });
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    conn.on('data', (data: any) => {
      const payload = data as { type?: string; collection?: SorterEntry[]; selectedIds?: string[] };
      if (payload?.type === 'SYNC_STATE') {
        if (Array.isArray(payload.collection)) {
          setPartnerOnlineCollection(payload.collection);
        }
        if (Array.isArray(payload.selectedIds)) {
          setPartnerOnlineSelectedIds(payload.selectedIds);
        }
      }
    });

    conn.on('close', () => {
      if (connRef.current !== conn) return;
      setOnlineStatus('DISCONNECTED');
      setOnlineRole(null);
      connRef.current = null;
      setPartnerOnlineCollection([]);
      setPartnerOnlineSelectedIds([]);
      setOnlineDisconnectNotice('The other person has disconnected from the online trade room.');
    });

    conn.on('error', (err: unknown) => {
      if (connRef.current !== conn) return;
      console.error('Peer connection error:', err);
      setOnlineStatus('DISCONNECTED');
      setOnlineDisconnectNotice('Connection lost or the other person disconnected.');
    });
  };

  const handleCreateOnlineLobby = async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activePeer = peerRef.current as any;
    if (activePeer) activePeer.destroy();

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }

    setOnlineRoomCode(code);
    setOnlineStatus('CREATING');
    setOnlineRole('HOST');
    setOnlineDisconnectNotice(null);

    try {
      const Peer = (await import('peerjs')).default;
      const peer = new Peer(`mudae-trade-${code}`, { debug: 1 });
      peerRef.current = peer;

      peer.on('open', () => {
        setOnlineStatus('WAITING');
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      peer.on('connection', (conn: any) => {
        setupConnection(conn);
      });

      peer.on('error', (err: unknown) => {
        console.error('Peer creation error:', err);
        setOnlineStatus('DISCONNECTED');
      });
    } catch (err) {
      console.error('Failed to initialize Peer:', err);
      setOnlineStatus('DISCONNECTED');
    }
  };

  const handleJoinOnlineLobby = async () => {
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const activePeer = peerRef.current as any;
    if (activePeer) activePeer.destroy();

    setOnlineRoomCode(code);
    setOnlineStatus('CONNECTING');
    setOnlineRole('GUEST');
    setOnlineDisconnectNotice(null);

    try {
      const Peer = (await import('peerjs')).default;
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let guestIdStr = '';
      for (let i = 0; i < 6; i++) guestIdStr += chars.charAt(Math.floor(Math.random() * chars.length));

      const peer = new Peer(`mudae-guest-${guestIdStr}`, { debug: 1 });
      peerRef.current = peer;

      peer.on('open', () => {
        const conn = peer.connect(`mudae-trade-${code}`, { reliable: true });
        setupConnection(conn);
      });

      peer.on('error', (err: unknown) => {
        console.error('Peer join error:', err);
        setOnlineStatus('DISCONNECTED');
      });
    } catch (err) {
      console.error('Failed to join Peer:', err);
      setOnlineStatus('DISCONNECTED');
    }
  };

  const handleDisconnectOnline = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conn = connRef.current as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const peer = peerRef.current as any;
    connRef.current = null;
    peerRef.current = null;
    if (conn) conn.close();
    if (peer) peer.destroy();
    setOnlineStatus('DISCONNECTED');
    setOnlineRole(null);
    setOnlineRoomCode('');
    setPartnerOnlineCollection([]);
    setPartnerOnlineSelectedIds([]);
    setOnlineDisconnectNotice(null);
  };

  const handleToggleMyOnlineCard = (id: string) => {
    const nextSelected = myOnlineSelectedIds.includes(id)
      ? myOnlineSelectedIds.filter((i) => i !== id)
      : [...myOnlineSelectedIds, id];

    setMyOnlineSelectedIds(nextSelected);
    broadcastMyState(myOnlineCollection, nextSelected);
  };

  const handleLoadMyOnlineCollection = () => {
    const parsed = parseEntries(myOnlineInput);
    setMyOnlineCollection(parsed);
    setMyOnlineSelectedIds([]);
    broadcastMyState(parsed, []);
  };

  const handleAddMyCustomKa = () => {
    const kaNum = parseInt(myCustomKa.replace(/,/g, ''), 10);
    if (isNaN(kaNum) || kaNum <= 0) return;
    const newEntry: SorterEntry = {
      id: `online-ka-${Date.now()}-${Math.random()}`,
      name: `${kaNum.toLocaleString()} Kakera`,
      kakera: kaNum.toString(),
    };
    const nextCollection = [newEntry, ...myOnlineCollection];
    setMyOnlineCollection(nextCollection);
    setMyCustomKa('');
    broadcastMyState(nextCollection, myOnlineSelectedIds);
  };

  const handleCopyRoomCode = async () => {
    if (!onlineRoomCode) return;
    try {
      await navigator.clipboard.writeText(onlineRoomCode);
      setOnlineCopyCodeLabel('Copied!');
      window.setTimeout(() => setOnlineCopyCodeLabel('Copy Code'), 1200);
    } catch {
      setOnlineCopyCodeLabel('Failed');
      window.setTimeout(() => setOnlineCopyCodeLabel('Copy Code'), 1200);
    }
  };



  const totalOfferingKa = useMemo(() => {
    return offeredCardIds.reduce((sum, id) => {
      const card = collectionA.find((c) => c.id === id);
      const ka = card?.kakera ? parseInt(card.kakera.replace(/,/g, ''), 10) : 0;
      return sum + (isNaN(ka) ? 0 : ka);
    }, 0);
  }, [offeredCardIds, collectionA]);

  const totalRequestingKa = useMemo(() => {
    return requestedCardIds.reduce((sum, id) => {
      const card = collectionB.find((c) => c.id === id);
      const ka = card?.kakera ? parseInt(card.kakera.replace(/,/g, ''), 10) : 0;
      return sum + (isNaN(ka) ? 0 : ka);
    }, 0);
  }, [requestedCardIds, collectionB]);

  const kaDifference = totalOfferingKa - totalRequestingKa;

  const offeringDiffText = kaDifference !== 0
    ? `(${kaDifference > 0 ? `+${kaDifference.toLocaleString()}` : kaDifference.toLocaleString()} ka)`
    : '(Even)';
  const offeringDiffColor = kaDifference > 0 ? 'text-emerald-400' : kaDifference < 0 ? 'text-rose-400' : 'text-slate-400';

  const requestingDiffText = kaDifference !== 0
    ? `(${kaDifference > 0 ? `-${kaDifference.toLocaleString()}` : `+${Math.abs(kaDifference).toLocaleString()}`} ka)`
    : '(Even)';
  const requestingDiffColor = kaDifference < 0 ? 'text-emerald-400' : kaDifference > 0 ? 'text-rose-400' : 'text-slate-400';

  const parseEntries = (input: string): SorterEntry[] => {
    if (!input.trim()) return [];

    return input
      .split(/\r?\n/)
      .map((line) => {
        const cleaned = line
          .replace(/\[([^\]]+)\]\((https?:\/?[^)]+)\)/g, '$2')
          .replace(/\*+/g, '')
          .replace(/<([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^>]+)>/g, '$1')
          .replace(/[\u200b\u200c\u200d\ufeff]/g, '')
          .trim();
        return cleaned;
      })
      .filter(Boolean)
      .map((line, index) => {
        const urlMatch = line.match(/(https?:\/\/\S+)/i);
        if (!urlMatch) return null;

        const imageUrl = urlMatch[1].replace(/^<+/, '').replace(/>+$/, '').trim();
        const textBefore = line.substring(0, line.indexOf(urlMatch[1])).trim();

        let claimRank: string | undefined;
        let remainingText = textBefore;
        const rankMatch = remainingText.match(/^#?([\d,]+)\s*-\s*/);
        if (rankMatch) {
          claimRank = rankMatch[1].replace(/,/g, '');
          remainingText = remainingText.substring(rankMatch[0].length).trim();
        }

        let kakera: string | undefined;
        const kakeraMatch = remainingText.match(/(\d[\d,]*)\s*ka\b/i);
        if (kakeraMatch) {
          kakera = kakeraMatch[1].replace(/,/g, '');
          remainingText = remainingText.replace(kakeraMatch[0], '').trim();
        }

        let name = remainingText
          .replace(/^-\s*/, '')
          .replace(/\s*-\s*$/, '')
          .trim();

        if (!name) {
          name = `Character ${index + 1}`;
        }

        return {
          id: `p-${index}`,
          name,
          imageUrl,
          kakera,
          claimRank,
        } as SorterEntry;
      })
      .filter((entry): entry is SorterEntry => Boolean(entry));
  };

  const handleToggleOffer = (id: string) => {
    setOfferedCardIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleToggleRequest = (id: string) => {
    setRequestedCardIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };
  const dragStateRef = useRef<{
    fromIndex: number;
    lastOverIndex: number;
    ghostEl: HTMLDivElement | null;
    moveHandler: (e: PointerEvent) => void;
    endHandler: () => void;
  } | null>(null);

  const getImageUrl = (imageUrl?: string) => {
    if (!imageUrl) return undefined;
    try {
      const parsedUrl = new URL(imageUrl);
      if (!['http:', 'https:'].includes(parsedUrl.protocol) || !allowedImageHosts.has(parsedUrl.hostname)) {
        return undefined;
      }

      return parsedUrl.toString();
    } catch {
      return undefined;
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (window.matchMedia('(pointer: coarse)').matches) {
      return;
    }

    const cursor = document.createElement('div');
    cursor.className = 'cursor-glow';
    document.body.appendChild(cursor);

    const moveCursor = (e: MouseEvent) => {
      cursor.style.left = e.clientX - 10 + 'px';
      cursor.style.top = e.clientY - 10 + 'px';
    };

    const handleMouseOver = (e: MouseEvent) => {
      const element = e.target as HTMLElement;
      const isClickable = element.closest('a, button, [role="button"], input, textarea, select') ||
        element.tagName === 'A' ||
        element.tagName === 'BUTTON' ||
        element.classList.contains('hover-glow') ||
        element.tagName === 'SVG' ||
        element.closest('svg');

      if (isClickable) {
        cursor.classList.add('hover');
      }
    };

    const handleMouseOut = () => {
      cursor.classList.remove('hover');
    };

    document.addEventListener('mousemove', moveCursor);
    document.addEventListener('mouseover', handleMouseOver);
    document.addEventListener('mouseout', handleMouseOut);

    return () => {
      document.removeEventListener('mousemove', moveCursor);
      document.removeEventListener('mouseover', handleMouseOver);
      document.removeEventListener('mouseout', handleMouseOut);
      if (document.body.contains(cursor)) {
        document.body.removeChild(cursor);
      }
    };
  }, []);

  const parsedPreview = useMemo(() => {
    return parseEntries(rawInput);
  }, [rawInput]);

  const persistCollection = async (name: string, existing?: SavedCollection) => {
    const collection: SavedCollection = {
      id: existing?.id ?? activeSavedCollectionId ?? `collection-${Date.now()}-${Math.random()}`,
      name,
      rawInput,
      entries: [...entries],
    };
    const nextCollections = [
      ...savedCollections.filter((saved) => saved.id !== collection.id),
      collection,
    ];

    try {
      await persistSavedCollections(nextCollections);
      setSavedCollections(nextCollections);
      setActiveSavedCollectionId(collection.id);
      setCollectionStoreError('');
      setIsCollectionsMenuOpen(false);
      setIsCollectionNameFormOpen(false);
      setPendingCollectionOverwriteId(null);
    } catch (error) {
      setCollectionStoreError(`Could not save collection: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleSaveCollection = async () => {
    if (!entries.length || !isCollectionStoreReady) return;
    const name = collectionNameInput.trim();
    if (!name) {
      setCollectionStoreError('Enter a collection name before saving.');
      return;
    }

    const existing = savedCollections.find((collection) => collection.name.toLowerCase() === name.toLowerCase());
    if (existing && existing.id !== activeSavedCollectionId && existing.id !== pendingCollectionOverwriteId) {
      setPendingCollectionOverwriteId(existing.id);
      return;
    }

    await persistCollection(name, existing);
  };

  const openSavedCollection = (collection: SavedCollection) => {
    setRawInput(collection.rawInput);
    setEntries([...collection.entries]);
    setActiveSavedCollectionId(collection.id);
    setIsDivorceMode(false);
    setSelectedForDivorce([]);
    setIsTradeMode(false);
    setSelectedForTrade([]);
    setSplitOutputs([]);
    setExportOutput('');
    setCollectionStoreError('');
    setIsCollectionsMenuOpen(false);
  };

  const handleOpenSavedCollection = (collection: SavedCollection) => {
    if (hasUnsavedCollection) {
      setPendingCollectionAction({ kind: 'open-saved', collectionId: collection.id, name: collection.name });
      return;
    }
    openSavedCollection(collection);
  };

  const handleRenameSavedCollection = async (collectionId: string) => {
    const name = editingCollectionName.trim();
    if (!name) {
      setCollectionStoreError('Enter a collection name before saving.');
      return;
    }

    const duplicate = savedCollections.find((collection) => (
      collection.id !== collectionId && collection.name.toLowerCase() === name.toLowerCase()
    ));
    if (duplicate) {
      setCollectionStoreError(`A collection named "${name}" already exists.`);
      return;
    }

    const nextCollections = savedCollections.map((collection) => (
      collection.id === collectionId ? { ...collection, name } : collection
    ));
    try {
      await persistSavedCollections(nextCollections);
      setSavedCollections(nextCollections);
      setEditingCollectionId(null);
      setEditingCollectionName('');
      setCollectionStoreError('');
    } catch (error) {
      setCollectionStoreError(`Could not rename collection: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleConfirmDeleteSavedCollection = async (collectionId: string) => {
    const nextCollections = savedCollections.filter((collection) => collection.id !== collectionId);
    try {
      await persistSavedCollections(nextCollections);
      setSavedCollections(nextCollections);
      if (activeSavedCollectionId === collectionId) setActiveSavedCollectionId(null);
      setCollectionStoreError('');
    } catch (error) {
      setCollectionStoreError(`Could not delete collection: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleConfirmCollectionAction = async () => {
    if (!pendingCollectionAction) return;
    if (pendingCollectionAction.kind === 'open-saved') {
      const collection = savedCollections.find((saved) => saved.id === pendingCollectionAction.collectionId);
      if (collection) openSavedCollection(collection);
    } else if (pendingCollectionAction.kind === 'delete-saved') {
      await handleConfirmDeleteSavedCollection(pendingCollectionAction.collectionId);
    } else {
      setEntries(parsedPreview);
      setActiveSavedCollectionId(null);
      setIsDivorceMode(false);
      setSelectedForDivorce([]);
      setIsTradeMode(false);
      setSelectedForTrade([]);
      setSplitOutputs([]);
      setExportOutput('');
    }
    setPendingCollectionAction(null);
  };

  const handleConfirmCollectionOverwrite = async () => {
    const existing = savedCollections.find((collection) => collection.id === pendingCollectionOverwriteId);
    const name = collectionNameInput.trim();
    if (!existing || !name) return;
    await persistCollection(name, existing);
  };

  const hasLoaded = entries.length > 0;
  const exportCommand = useMemo(() => {
    if (!entries.length) return '';
    return `$sm ${entries.map((entry) => entry.name).join(' $ ')}`;
  }, [entries]);
  const isSingleSmTooLong = exportCommand.length > 2000;

  const buildSmCommands = (names: string[]): string[] => {
    if (!names.length) return [];
    const limit = 2000;
    const commands: string[] = [];
    let current = `$sm ${names[0]}`;
    let lastAddedName = names[0];

    for (let i = 1; i < names.length; i++) {
      const attempt = `${current} $ ${names[i]}`;
      if (attempt.length > limit) {
        commands.push(current);
        current = `$smpos ${lastAddedName} $ ${names[i]}`;
        lastAddedName = names[i];
      } else {
        current = attempt;
        lastAddedName = names[i];
      }
    }
    commands.push(current);
    return commands;
  };

  const handleApply = () => {
    if (entries.length && hasUnsavedCollection) {
      setPendingCollectionAction({ kind: 'load-pasted' });
      return;
    }
    setEntries(parsedPreview);
    setActiveSavedCollectionId(null);
    setIsDivorceMode(false);
    setSelectedForDivorce([]);
    setIsTradeMode(false);
    setSelectedForTrade([]);
    setSplitOutputs([]);
    setExportOutput('');
  };

  const handleClear = () => {
    setRawInput('');
    setEntries([]);
    setDraggedIndex(null);
    setDragOverIndex(null);
    setIsDivorceMode(false);
    setSelectedForDivorce([]);
    setIsTradeMode(false);
    setSelectedForTrade([]);
    setSplitOutputs([]);
    setExportOutput('');
  };

  const moveEntry = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;

    setEntries((prev) => {
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= prev.length || toIndex >= prev.length) {
        return prev;
      }

      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  };

  const handlePointerDown = (index: number, entry: SorterEntry, event: React.PointerEvent<HTMLElement>) => {
    if (
      event.pointerType === 'touch' &&
      !(event.target instanceof Element && event.target.closest('[data-drag-handle]'))
    ) {
      return;
    }

    if (isDivorceMode || isTradeMode) return;
    if (event.button !== 0) return;
    event.preventDefault();

    const ghost = document.createElement('div');
    ghost.style.cssText = [
      'position:fixed',
      'pointer-events:none',
      'z-index:9999',
      'background:rgba(15,23,42,0.92)',
      'border:1px solid rgba(148,163,184,0.35)',
      'border-radius:6px',
      'padding:4px',
      'max-width:72px',
      'box-shadow:0 8px 32px rgba(0,0,0,0.6)',
      'transform:scale(1.06)',
      'overflow:hidden',
    ].join(';');

    const imageSrc = getImageUrl(entry.imageUrl);
    if (imageSrc) {
      const img = document.createElement('img');
      img.src = imageSrc;
      img.style.cssText = 'width:64px;height:96px;object-fit:cover;border-radius:4px;display:block;';
      ghost.appendChild(img);
    } else {
      ghost.style.color = '#f8fafc';
      ghost.style.fontSize = '10px';
      ghost.style.padding = '8px';
      ghost.textContent = entry.name;
    }

    document.body.appendChild(ghost);
    setDraggedIndex(index);
    setDragOverIndex(index);

    const moveHandler = (e: PointerEvent) => {
      if (!dragStateRef.current) return;
      ghost.style.left = `${e.clientX + 14}px`;
      ghost.style.top = `${e.clientY - 10}px`;

      ghost.style.display = 'none';
      const els = document.elementsFromPoint(e.clientX, e.clientY);
      ghost.style.display = '';
      for (const el of els) {
        const li = (el as HTMLElement).closest('[data-entry-index]') as HTMLElement | null;
        if (li) {
          const over = parseInt(li.dataset.entryIndex ?? '', 10);
          if (!Number.isNaN(over) && over !== dragStateRef.current.lastOverIndex) {
            dragStateRef.current.lastOverIndex = over;
            setDragOverIndex(over);
          }
          break;
        }
      }
    };

    const endHandler = () => {
      if (!dragStateRef.current) return;
      const { fromIndex, lastOverIndex, ghostEl } = dragStateRef.current;
      if (ghostEl && document.body.contains(ghostEl)) document.body.removeChild(ghostEl);
      moveEntry(fromIndex, lastOverIndex);
      setDraggedIndex(null);
      setDragOverIndex(null);
      dragStateRef.current = null;
      document.removeEventListener('pointermove', moveHandler);
      document.removeEventListener('pointerup', endHandler);
      document.removeEventListener('pointercancel', endHandler);
    };

    dragStateRef.current = { fromIndex: index, lastOverIndex: index, ghostEl: ghost, moveHandler, endHandler };
    document.addEventListener('pointermove', moveHandler);
    document.addEventListener('pointerup', endHandler);
    document.addEventListener('pointercancel', endHandler);
  };

  const handleExport = async () => {
    if (!exportCommand) return;
    setExportOutput(exportCommand);
    setSplitOutputs([]);
    setCopyLabel('Copy');
  };

  const handleExportSplit = () => {
    const names = entries.map((e) => e.name);
    const commands = buildSmCommands(names);
    setSplitOutputs(commands);
    setSplitCopyLabels(commands.map(() => 'Copy'));
    setExportOutput('');
  };

  const handleToggleDivorceMode = () => {
    if (!isDivorceMode) {
      setIsTradeMode(false);
      setSelectedForTrade([]);
    }

    setIsDivorceMode((prev) => {
      if (prev) {
        setSelectedForDivorce([]);
      }
      return !prev;
    });
  };

  const handleToggleDivorceSelection = (entryId: string) => {
    if (!isDivorceMode) return;

    setSelectedForDivorce((prev) => {
      if (prev.includes(entryId)) {
        return prev.filter((id) => id !== entryId);
      }
      return [...prev, entryId];
    });
  };

  const handleFinalizeDivorce = () => {
    if (!selectedForDivorce.length) return;

    const selectedNames = selectedForDivorce
      .map((id) => entries.find((entry) => entry.id === id)?.name)
      .filter((name): name is string => Boolean(name));

    if (!selectedNames.length) return;

    setExportOutput(`$divorce ${selectedNames.join(' $ ')}`);
    setCopyLabel('Copy');
    setSplitOutputs([]);
    if (removeDivorcedFromCollection) {
      const selectedIds = new Set(selectedForDivorce);
      const remainingEntries = entries.filter((entry) => !selectedIds.has(entry.id));
      setEntries(remainingEntries);
      setRawInput(remainingEntries.map((entry) => (
        `${entry.claimRank ? `#${entry.claimRank} - ` : ''}${entry.name}${entry.kakera ? ` ${entry.kakera} ka` : ''}${entry.imageUrl ? ` - ${entry.imageUrl}` : ''}`
      )).join('\n'));
    }
    setIsDivorceMode(false);
    setSelectedForDivorce([]);
  };

  const handleToggleTradeMode = () => {
    if (!isTradeMode) {
      setIsDivorceMode(false);
      setSelectedForDivorce([]);
    }

    setIsTradeMode((prev) => {
      if (prev) {
        setSelectedForTrade([]);
      }
      return !prev;
    });
  };

  const handleToggleTradeSelection = (entryId: string) => {
    if (!isTradeMode) return;

    setSelectedForTrade((prev) => {
      if (prev.includes(entryId)) {
        return prev.filter((id) => id !== entryId);
      }
      return [...prev, entryId];
    });
  };

  const handleFinalizeTrade = () => {
    if (!selectedForTrade.length) return;

    const selectedNames = selectedForTrade
      .map((id) => entries.find((entry) => entry.id === id)?.name)
      .filter((name): name is string => Boolean(name));

    if (!selectedNames.length) return;

    setExportOutput(`$trade "recipient" ${selectedNames.join(' $ ')}`);
    setCopyLabel('Copy');
    setIsTradeMode(false);
    setSelectedForTrade([]);
  };

  const handleCopyExport = async () => {
    if (!exportOutput) return;

    try {
      await navigator.clipboard.writeText(exportOutput);
      setCopyLabel('Copied');
      window.setTimeout(() => setCopyLabel('Copy'), 1200);
    } catch {
      setCopyLabel('Failed');
      window.setTimeout(() => setCopyLabel('Copy'), 1200);
    }
  };

  const handleCopyMmkrCommand = async () => {
    try {
      await navigator.clipboard.writeText('$mmkr-a+i-s');
      setMmkrCopyLabel('Copied');
      window.setTimeout(() => setMmkrCopyLabel('Copy $mmkr-a+i-s'), 1200);
    } catch {
      setMmkrCopyLabel('Failed');
      window.setTimeout(() => setMmkrCopyLabel('Copy $mmkr-a+i-s'), 1200);
    }
  };

  return (
    <div className="relative min-h-screen bg-black text-slate-300 font-sans animate-fade-in">
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-purple-950 via-slate-950 to-black transition-opacity duration-700 ${isDivorceMode ? 'opacity-100' : 'opacity-0'}`}
      ></div>
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-950 to-black transition-opacity duration-700 ${isTradeMode ? 'opacity-100' : 'opacity-0'}`}
      ></div>
      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col px-4 py-10 sm:px-6 sm:py-16 md:px-10 lg:px-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex flex-col gap-3">
            <h1 className="text-3xl font-bold text-slate-200 sm:text-4xl">Mudae Sorter</h1>
            <p className="max-w-2xl text-sm text-slate-400">
              Organize your Mudae collection, select characters for trades or divorces, and export commands for Discord.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 self-end">
            <button
              type="button"
              onClick={() => setIsChangelogOpen(true)}
              className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
            >
              Changelog
            </button>
            <span className="rounded-lg border border-slate-800 px-3 py-2 text-xs font-mono text-slate-400">
              v{packageInfo.version}
            </span>
          </div>
        </div>

        {isChangelogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="changelog-title"
              className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-950 p-5 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="changelog-title" className="text-lg font-bold text-slate-100">What&apos;s new in v{packageInfo.version}</h2>
                  <p className="mt-1 text-xs text-slate-400">Latest changes</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsChangelogOpen(false)}
                  aria-label="Close changelog"
                  className="rounded-md px-2 py-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  ×
                </button>
              </div>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-300">
                <li>Save and reopen sorter collections, with a warning before unsaved work is replaced.</li>
                <li>Edit saved collection names or delete saved collections.</li>
                <li>Optionally remove divorced cards from the loaded collection.</li>
                <li>Fixed the collection save flow in the Electron app.</li>
              </ul>
            </section>
          </div>
        )}

        {pendingCollectionAction && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
            <section
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="collection-warning-title"
              className="w-full max-w-md rounded-xl border border-amber-500/30 bg-slate-950 p-5 shadow-2xl"
            >
              <h2 id="collection-warning-title" className="text-lg font-bold text-slate-100">
                {pendingCollectionAction.kind === 'delete-saved' ? 'Delete saved collection?' : 'Unsaved collection'}
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                {pendingCollectionAction.kind === 'open-saved'
                  ? `Opening "${pendingCollectionAction.name}" will discard the current unsaved collection and pasted input.`
                  : pendingCollectionAction.kind === 'delete-saved'
                    ? `Delete "${pendingCollectionAction.name}"? This cannot be undone.`
                    : 'Loading this collection will replace your current unsaved collection.'}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingCollectionAction(null)}
                  className="min-h-10 rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCollectionAction}
                  className={`min-h-10 rounded-lg px-4 py-2 text-xs font-semibold ${pendingCollectionAction.kind === 'delete-saved' ? 'bg-rose-500/20 text-rose-100 hover:bg-rose-500/30' : 'bg-amber-400/20 text-amber-100 hover:bg-amber-400/30'}`}
                >
                  {pendingCollectionAction.kind === 'delete-saved' ? 'Delete collection' : 'Replace collection'}
                </button>
              </div>
            </section>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-800 pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('sorter')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${activeTab === 'sorter' ? 'bg-teal-400/20 text-teal-300 border border-teal-400/40' : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'}`}
          >
            Sorter
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trade')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${activeTab === 'trade' ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40' : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'}`}
          >
            Local Trade Zone
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('online')}
            className={`rounded-lg px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${activeTab === 'online' ? 'bg-indigo-400/20 text-indigo-300 border border-indigo-400/40' : 'bg-slate-900/60 text-slate-400 hover:text-slate-200'}`}
          >
            Online Trade Zone
          </button>
        </div>

        {activeTab === 'trade' && (
          <div className="mt-6 flex flex-col gap-8">
            <section className="rounded-xl border border-emerald-500/20 bg-slate-900/50 p-4 sm:p-6 shadow-lg shadow-emerald-950/20">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-emerald-300">Trade Zone Central</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Load your collection on the left and your partner&apos;s collection on the right. Click cards to place them into the trade exchange.
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-400 italic flex-shrink-0">
                  Screenshot this box!
                </span>
              </div>

              <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-teal-300">
                    You Give (Offering): {offeredCardIds.length} cards — Total: {totalOfferingKa.toLocaleString()} ka <span className={offeringDiffColor}>{offeringDiffText}</span>
                  </h3>
                  <TradeCommandControl names={getTradeCommandNames(offeredCardIds, collectionA)} />
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 min-h-[120px]">
                    {offeredCardIds.length === 0 ? (
                      <div className="col-span-full flex items-center justify-center text-xs text-slate-500 italic py-6 border border-dashed border-slate-800 rounded-lg">
                        Click cards in Collection A to add to offer
                      </div>
                    ) : (
                      offeredCardIds.map((id) => {
                        const card = collectionA.find(c => c.id === id);
                        if (!card) return null;
                        return (
                          <div
                            key={id}
                            className="relative overflow-hidden rounded-md border border-teal-500/40 bg-slate-900 shadow transition"
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img
                                  src={getImageUrl(card.imageUrl)}
                                  alt={card.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-10 w-10 object-contain drop-shadow" />
                                  <span className="text-[10px] font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-400">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-teal-300">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleOffer(id)}
                              className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-teal-200 hover:bg-red-500 hover:text-white"
                              title="Remove from offer"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                    You Receive (Requesting): {requestedCardIds.length} cards — Total: {totalRequestingKa.toLocaleString()} ka <span className={requestingDiffColor}>{requestingDiffText}</span>
                  </h3>
                  <TradeCommandControl names={getTradeCommandNames(requestedCardIds, collectionB)} />
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 min-h-[120px]">
                    {requestedCardIds.length === 0 ? (
                      <div className="col-span-full flex items-center justify-center text-xs text-slate-500 italic py-6 border border-dashed border-slate-800 rounded-lg">
                        Click cards in Collection B to add to request
                      </div>
                    ) : (
                      requestedCardIds.map((id) => {
                        const card = collectionB.find(c => c.id === id);
                        if (!card) return null;
                        return (
                          <div
                            key={id}
                            className="relative overflow-hidden rounded-md border border-purple-500/40 bg-slate-900 shadow transition"
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img
                                  src={getImageUrl(card.imageUrl)}
                                  alt={card.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-10 w-10 object-contain drop-shadow" />
                                  <span className="text-[10px] font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-400">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-purple-300">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleRequest(id)}
                              className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-purple-200 hover:bg-red-500 hover:text-white"
                              title="Remove from request"
                            >
                              ×
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="rounded-xl border border-slate-200/10 bg-slate-900/40 p-4 sm:p-6 flex flex-col gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-teal-300">Collection A (Your Cards)</h2>
                  <p className="mt-1 text-xs text-slate-400">Paste your collection list to offer cards from.</p>
                </div>
                <textarea
                  value={tradeInputA}
                  onChange={(e) => setTradeInputA(e.target.value)}
                  rows={4}
                  placeholder="#401 - Character A 321 ka - https://..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200 font-mono focus:border-teal-400 focus:outline-none resize-y"
                />
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setCollectionA(parseEntries(tradeInputA));
                      setOfferedCardIds([]);
                    }}
                    className="min-h-10 rounded-lg bg-teal-400/20 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-teal-200 border border-teal-400/40 transition hover:bg-teal-400/30"
                  >
                    Load Collection A ({parseEntries(tradeInputA).length})
                  </button>
                  <input
                    type="text"
                    value={customKaA}
                    onChange={(e) => setCustomKaA(e.target.value)}
                    placeholder="Pure ka (e.g. 500)"
                    className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-teal-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomKaA}
                    className="min-h-10 rounded-lg bg-amber-500/20 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-amber-200 border border-amber-500/40 transition hover:bg-amber-500/30"
                  >
                    + Add Ka
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTradeInputA(''); setCollectionA([]); setOfferedCardIds([]); }}
                    className="min-h-10 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-400 hover:bg-slate-800"
                  >
                    Clear
                  </button>
                </div>

                {collectionA.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs text-slate-400 mb-2">Click cards to add/remove from your trade offer:</p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[400px] overflow-y-auto pr-1">
                      {collectionA.map((card) => {
                        const isOffered = offeredCardIds.includes(card.id);
                        return (
                          <div
                            key={card.id}
                            onClick={() => handleToggleOffer(card.id)}
                            className={`cursor-pointer overflow-hidden rounded-md border bg-slate-900 transition relative ${isOffered ? 'border-teal-400 ring-2 ring-teal-400/50 bg-teal-950/40' : 'border-slate-800 hover:border-slate-700'}`}
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-12 w-12 object-contain drop-shadow" />
                                  <span className="text-xs font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-300">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-teal-200">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            {isOffered && (
                              <div className="absolute top-1 right-1 rounded bg-teal-500 text-black px-1.5 py-0.5 text-[9px] font-bold">
                                OFFERING
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-slate-200/10 bg-slate-900/40 p-4 sm:p-6 flex flex-col gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-purple-300">Collection B (Partner&apos;s Cards)</h2>
                  <p className="mt-1 text-xs text-slate-400">Paste partner&apos;s collection list to request cards from.</p>
                </div>
                <textarea
                  value={tradeInputB}
                  onChange={(e) => setTradeInputB(e.target.value)}
                  rows={4}
                  placeholder="#12 - Character B 450 ka - https://..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200 font-mono focus:border-purple-400 focus:outline-none resize-y"
                />
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setCollectionB(parseEntries(tradeInputB));
                      setRequestedCardIds([]);
                    }}
                    className="min-h-10 rounded-lg bg-purple-400/20 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-purple-200 border border-purple-400/40 transition hover:bg-purple-400/30"
                  >
                    Load Collection B ({parseEntries(tradeInputB).length})
                  </button>
                  <input
                    type="text"
                    value={customKaB}
                    onChange={(e) => setCustomKaB(e.target.value)}
                    placeholder="Pure ka (e.g. 500)"
                    className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-purple-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomKaB}
                    className="min-h-10 rounded-lg bg-amber-500/20 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-amber-200 border border-amber-500/40 transition hover:bg-amber-500/30"
                  >
                    + Add Ka
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTradeInputB(''); setCollectionB([]); setRequestedCardIds([]); }}
                    className="min-h-10 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-400 hover:bg-slate-800"
                  >
                    Clear
                  </button>
                </div>

                {collectionB.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs text-slate-400 mb-2">Click cards to add/remove from your trade request:</p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[400px] overflow-y-auto pr-1">
                      {collectionB.map((card) => {
                        const isRequested = requestedCardIds.includes(card.id);
                        return (
                          <div
                            key={card.id}
                            onClick={() => handleToggleRequest(card.id)}
                            className={`cursor-pointer overflow-hidden rounded-md border bg-slate-900 transition relative ${isRequested ? 'border-purple-400 ring-2 ring-purple-400/50 bg-purple-950/40' : 'border-slate-800 hover:border-slate-700'}`}
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-12 w-12 object-contain drop-shadow" />
                                  <span className="text-xs font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-300">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-purple-200">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            {isRequested && (
                              <div className="absolute top-1 right-1 rounded bg-purple-500 text-black px-1.5 py-0.5 text-[9px] font-bold">
                                REQUESTING
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === 'online' && (
          <div className="mt-6 flex flex-col gap-8">
            {/* Connection / Lobby Control Bar */}
            <section className="rounded-xl border border-indigo-500/20 bg-slate-900/60 p-4 sm:p-6 shadow-lg shadow-indigo-950/20">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-indigo-300">Online Trade Lobby</h2>
                  <p className="mt-1 text-xs text-slate-400">
                    Connect with a partner in real-time across two devices using a 6-character room code.
                  </p>
                </div>
                {onlineStatus === 'CONNECTED' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-400 border border-emerald-500/30">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      Connected ({onlineRole === 'HOST' ? 'Host' : 'Guest'})
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRoomCode}
                      className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                    >
                      {onlineCopyCodeLabel} ({onlineRoomCode})
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectOnline}
                      className="rounded-lg bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-300 border border-rose-500/30 hover:bg-rose-500/30"
                    >
                      Disconnect
                    </button>
                  </div>
                )}
              </div>

              {onlineDisconnectNotice && (
                <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-950/40 p-4 text-xs font-semibold text-amber-200 flex items-center justify-between">
                  <span>{onlineDisconnectNotice}</span>
                  <button
                    type="button"
                    onClick={() => setOnlineDisconnectNotice(null)}
                    className="text-amber-400 hover:text-white ml-2 text-sm font-bold"
                  >
                    ×
                  </button>
                </div>
              )}

              {onlineStatus === 'DISCONNECTED' && (
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-slate-800">
                  <div className="flex flex-col gap-3 rounded-lg bg-slate-950/60 p-4 border border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Host a New Room</h3>
                    <p className="text-xs text-slate-400">Generate a unique 6-character room code to give to your trade partner.</p>
                    <button
                      type="button"
                      onClick={handleCreateOnlineLobby}
                      className="mt-2 min-h-11 rounded-lg bg-indigo-500/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-indigo-200 border border-indigo-500/40 transition hover:bg-indigo-500/30"
                    >
                      + Create Lobby Code
                    </button>
                  </div>

                  <div className="flex flex-col gap-3 rounded-lg bg-slate-950/60 p-4 border border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">Join Existing Room</h3>
                    <p className="text-xs text-slate-400">Enter the 6-character room code created by your trade partner.</p>
                    <div className="flex gap-2 mt-1">
                      <input
                        type="text"
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value)}
                        placeholder="e.g. K7A29M"
                        maxLength={6}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs uppercase text-slate-200 focus:border-indigo-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleJoinOnlineLobby}
                        disabled={!joinCodeInput.trim()}
                        className="min-h-11 rounded-lg bg-indigo-500 px-5 py-2 text-xs font-bold uppercase tracking-wider text-black transition hover:bg-indigo-400 disabled:opacity-50 flex-shrink-0"
                      >
                        Join Room
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(onlineStatus === 'CREATING' || onlineStatus === 'WAITING' || onlineStatus === 'CONNECTING') && (
                <div className="mt-6 flex flex-col items-center justify-center p-8 rounded-lg bg-slate-950/60 border border-indigo-500/30 text-center gap-3">
                  <div className="h-6 w-6 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin"></div>
                  <div>
                    <span className="text-sm font-bold text-slate-200">
                      {onlineStatus === 'WAITING' ? `Waiting for partner to join...` : `Connecting to room...`}
                    </span>
                    <p className="text-xs text-slate-400 mt-1">
                      Share this Room Code with your partner: <strong className="text-indigo-300 font-mono text-sm uppercase">{onlineRoomCode}</strong>
                    </p>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button
                      type="button"
                      onClick={handleCopyRoomCode}
                      className="rounded-lg bg-indigo-500/20 px-4 py-1.5 text-xs font-semibold text-indigo-200 border border-indigo-500/40 hover:bg-indigo-500/30"
                    >
                      {onlineCopyCodeLabel}
                    </button>
                    <button
                      type="button"
                      onClick={handleDisconnectOnline}
                      className="rounded-lg border border-slate-700 px-4 py-1.5 text-xs font-semibold text-slate-400 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Central Live Exchange - Only visible when connected */}
            {onlineStatus === 'CONNECTED' && (
              <section className="rounded-xl border border-indigo-500/20 bg-slate-900/50 p-4 sm:p-6 shadow-lg shadow-indigo-950/20">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h2 className="text-sm font-bold uppercase tracking-widest text-indigo-300">Live Exchange</h2>
                    <p className="mt-1 text-xs text-slate-400">
                      Live exchange updates automatically in real-time as both of you choose cards on your devices.
                    </p>
                  </div>
                  <span className="text-xs font-medium text-slate-400 italic flex-shrink-0">
                    Screenshot this
                  </span>
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-teal-300">
                      You Give (Offering): {myOnlineSelectedIds.length} cards — Total: {myOnlineTotalKa.toLocaleString()} ka <span className={onlineMyDiffColor}>{onlineMyDiffText}</span>
                    </h3>
                    <TradeCommandControl names={getTradeCommandNames(myOnlineSelectedIds, myOnlineCollection)} />
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 min-h-[120px]">
                      {myOnlineSelectedIds.length === 0 ? (
                        <div className="col-span-full flex items-center justify-center text-xs text-slate-500 italic py-6 border border-dashed border-slate-800 rounded-lg">
                          Click cards in your collection below to offer
                        </div>
                      ) : (
                        myOnlineSelectedIds.map((id) => {
                          const card = myOnlineCollection.find((c) => c.id === id);
                          if (!card) return null;
                          return (
                            <div
                              key={id}
                              className="relative overflow-hidden rounded-md border border-teal-500/40 bg-slate-900 shadow transition"
                            >
                              <div className="aspect-[2/3] w-full bg-slate-800">
                                {card.imageUrl ? (
                                  <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                    <img src="/Kakera.webp" alt="Kakera" className="h-10 w-10 object-contain drop-shadow" />
                                    <span className="text-[10px] font-extrabold mt-1">{card.kakera} ka</span>
                                  </div>
                                )}
                              </div>
                              <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                                {card.claimRank && <div className="text-[9px] text-slate-400">Claim #{card.claimRank}</div>}
                                {card.kakera && <div className="text-[9px] font-semibold text-teal-300">{card.kakera} ka</div>}
                                <div className="truncate">{card.name}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleToggleMyOnlineCard(id)}
                                className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-teal-200 hover:bg-red-500 hover:text-white"
                                title="Remove"
                              >
                                ×
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-300">
                      Partner Gives (Requesting): {partnerOnlineSelectedIds.length} cards — Total: {partnerOnlineTotalKa.toLocaleString()} ka <span className={onlinePartnerDiffColor}>{onlinePartnerDiffText}</span>
                    </h3>
                    <TradeCommandControl names={getTradeCommandNames(partnerOnlineSelectedIds, partnerOnlineCollection)} />
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 min-h-[120px]">
                      {partnerOnlineSelectedIds.length === 0 ? (
                        <div className="col-span-full flex items-center justify-center text-xs text-slate-500 italic py-6 border border-dashed border-slate-800 rounded-lg">
                          Waiting for partner to offer cards...
                        </div>
                      ) : (
                        partnerOnlineSelectedIds.map((id) => {
                          const card = partnerOnlineCollection.find((c) => c.id === id);
                          if (!card) return null;
                          return (
                            <div
                              key={id}
                              className="relative overflow-hidden rounded-md border border-purple-500/40 bg-slate-900 shadow transition"
                            >
                              <div className="aspect-[2/3] w-full bg-slate-800">
                                {card.imageUrl ? (
                                  <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                                ) : (
                                  <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                    <img src="/Kakera.webp" alt="Kakera" className="h-10 w-10 object-contain drop-shadow" />
                                    <span className="text-[10px] font-extrabold mt-1">{card.kakera} ka</span>
                                  </div>
                                )}
                              </div>
                              <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                                {card.claimRank && <div className="text-[9px] text-slate-400">Claim #{card.claimRank}</div>}
                                {card.kakera && <div className="text-[9px] font-semibold text-purple-300">{card.kakera} ka</div>}
                                <div className="truncate">{card.name}</div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* Bottom Two Collections */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* My Collection Section */}
              <section className="rounded-xl border border-slate-200/10 bg-slate-900/40 p-4 sm:p-6 flex flex-col gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-teal-300">Your Collection</h2>
                  <p className="mt-1 text-xs text-slate-400">Paste your collection list to offer cards from.</p>
                </div>
                <textarea
                  value={myOnlineInput}
                  onChange={(e) => setMyOnlineInput(e.target.value)}
                  rows={4}
                  placeholder="#401 - Character A 321 ka - https://..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200 font-mono focus:border-teal-400 focus:outline-none resize-y"
                />
                <div className="flex flex-wrap gap-2 items-center">
                  <button
                    type="button"
                    onClick={handleLoadMyOnlineCollection}
                    className="min-h-10 rounded-lg bg-teal-400/20 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-teal-200 border border-teal-400/40 transition hover:bg-teal-400/30"
                  >
                    Load Collection ({parseEntries(myOnlineInput).length})
                  </button>
                  <input
                    type="text"
                    value={myCustomKa}
                    onChange={(e) => setMyCustomKa(e.target.value)}
                    placeholder="Pure ka (e.g. 500)"
                    className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200 focus:border-teal-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddMyCustomKa}
                    className="min-h-10 rounded-lg bg-amber-500/20 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-amber-200 border border-amber-500/40 transition hover:bg-amber-500/30"
                  >
                    + Add Ka
                  </button>
                  <button
                    type="button"
                    onClick={() => { setMyOnlineInput(''); setMyOnlineCollection([]); setMyOnlineSelectedIds([]); broadcastMyState([], []); }}
                    className="min-h-10 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-400 hover:bg-slate-800"
                  >
                    Clear
                  </button>
                </div>

                {myOnlineCollection.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs text-slate-400 mb-2">Click cards to add/remove from your trade offer:</p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[400px] overflow-y-auto pr-1">
                      {myOnlineCollection.map((card) => {
                        const isOffered = myOnlineSelectedIds.includes(card.id);
                        return (
                          <div
                            key={card.id}
                            onClick={() => handleToggleMyOnlineCard(card.id)}
                            className={`cursor-pointer overflow-hidden rounded-md border bg-slate-900 transition relative ${isOffered ? 'border-teal-400 ring-2 ring-teal-400/50 bg-teal-950/40' : 'border-slate-800 hover:border-slate-700'}`}
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-12 w-12 object-contain drop-shadow" />
                                  <span className="text-xs font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-300">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-teal-200">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            {isOffered && (
                              <div className="absolute top-1 right-1 rounded bg-teal-500 text-black px-1.5 py-0.5 text-[9px] font-bold">
                                OFFERING
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* Partner's Live Collection Section */}
              <section className="rounded-xl border border-slate-200/10 bg-slate-900/40 p-4 sm:p-6 flex flex-col gap-4">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-widest text-purple-300">Partner&apos;s Collection (Live)</h2>
                  <p className="mt-1 text-xs text-slate-400">Updates live as your partner loads cards on their device.</p>
                </div>

                {partnerOnlineCollection.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 rounded-lg bg-slate-950/60 border border-slate-800 text-center italic text-xs text-slate-500">
                    Waiting for partner to load their collection...
                  </div>
                ) : (
                  <div className="mt-2">
                    <p className="text-xs text-slate-400 mb-2">Partner&apos;s cards and current offers:</p>
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-[460px] overflow-y-auto pr-1">
                      {partnerOnlineCollection.map((card) => {
                        const isSelectedByPartner = partnerOnlineSelectedIds.includes(card.id);
                        return (
                          <div
                            key={card.id}
                            className={`overflow-hidden rounded-md border bg-slate-900 transition relative ${isSelectedByPartner ? 'border-purple-400 ring-2 ring-purple-400/50 bg-purple-950/40' : 'border-slate-800'}`}
                          >
                            <div className="aspect-[2/3] w-full bg-slate-800">
                              {card.imageUrl ? (
                                <img src={getImageUrl(card.imageUrl)} alt={card.name} referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                              ) : (
                                <div className="flex flex-col h-full w-full items-center justify-center bg-gradient-to-br from-amber-950/90 to-yellow-950/70 text-amber-200 p-2 text-center">
                                  <img src="/Kakera.webp" alt="Kakera" className="h-12 w-12 object-contain drop-shadow" />
                                  <span className="text-xs font-extrabold mt-1">{card.kakera} ka</span>
                                </div>
                              )}
                            </div>
                            <div className="p-1.5 text-[11px] text-slate-200 font-medium" title={card.name}>
                              {card.claimRank && <div className="text-[9px] text-slate-300">Claim #{card.claimRank}</div>}
                              {card.kakera && <div className="text-[9px] font-semibold text-purple-200">{card.kakera} ka</div>}
                              <div className="truncate">{card.name}</div>
                            </div>
                            {isSelectedByPartner && (
                              <div className="absolute top-1 right-1 rounded bg-purple-500 text-black px-1.5 py-0.5 text-[9px] font-bold">
                                OFFERED
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === 'sorter' && (
          <>
            <section className="mt-8 rounded-xl border border-slate-200/10 bg-slate-900/40 p-4 sm:p-6">
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-widest text-slate-200">Paste Collection</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Paste your $mmkr-a+i-s output lines in the format: #Rank - Name Kakera ka - URL
                </p>
              </div>
              <textarea
                className="min-h-[160px] w-full rounded-lg border border-slate-200/10 bg-slate-950/40 px-4 py-3 text-sm text-slate-200 placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none"
                placeholder={`Arlecchino - https://mudae.net/uploads/...
Saber - https://mudae.net/uploads/...`}
                value={rawInput}
                onChange={(event) => setRawInput(event.target.value)}
              />
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
                <div className="relative">
                  <button
                    className="min-h-11 w-full rounded-lg border border-slate-200/20 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 disabled:opacity-50 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-4"
                    type="button"
                    aria-expanded={isCollectionsMenuOpen}
                    aria-haspopup="menu"
                    disabled={!isCollectionStoreReady}
                    onClick={() => setIsCollectionsMenuOpen((open) => !open)}
                  >
                    Collections
                  </button>
                  {isCollectionsMenuOpen && (
                    <div role="menu" className="absolute left-0 top-full z-30 mt-2 w-64 rounded-lg border border-slate-700 bg-slate-950 p-2 shadow-xl">
                      {!isCollectionNameFormOpen ? (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCollectionNameInput(activeSavedCollection?.name ?? '');
                            setPendingCollectionOverwriteId(null);
                            setCollectionStoreError('');
                            setIsCollectionNameFormOpen(true);
                          }}
                          disabled={!entries.length}
                          className="w-full rounded-md px-3 py-2 text-left text-xs font-semibold text-teal-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Save current collection...
                        </button>
                      ) : (
                        <div className="space-y-2 p-2">
                          <label htmlFor="saved-collection-name" className="block text-xs font-semibold text-slate-300">
                            Collection name
                          </label>
                          <input
                            id="saved-collection-name"
                            autoFocus
                            value={collectionNameInput}
                            onChange={(event) => {
                              setCollectionNameInput(event.target.value);
                              setPendingCollectionOverwriteId(null);
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                if (pendingCollectionOverwriteId) {
                                  void handleConfirmCollectionOverwrite();
                                } else {
                                  void handleSaveCollection();
                                }
                              }
                            }}
                            placeholder="Name this collection"
                            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-teal-400 focus:outline-none"
                          />
                          {pendingCollectionOverwriteId && (
                            <p className="text-xs text-amber-200">A collection with this name exists. Replace it?</p>
                          )}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsCollectionNameFormOpen(false);
                                setPendingCollectionOverwriteId(null);
                              }}
                              className="rounded-md px-2 py-1.5 text-xs text-slate-400 hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={pendingCollectionOverwriteId ? handleConfirmCollectionOverwrite : handleSaveCollection}
                              className="rounded-md bg-teal-400/20 px-3 py-1.5 text-xs font-semibold text-teal-100 hover:bg-teal-400/30"
                            >
                              {pendingCollectionOverwriteId ? 'Replace' : 'Save'}
                            </button>
                          </div>
                        </div>
                      )}
                      <div className="my-1 border-t border-slate-800" />
                      {savedCollections.length ? savedCollections.map((collection) => (
                        <div key={collection.id} className="rounded-md">
                          {editingCollectionId === collection.id ? (
                            <div className="space-y-2 p-2">
                              <input
                                autoFocus
                                aria-label={`New name for ${collection.name}`}
                                value={editingCollectionName}
                                onChange={(event) => setEditingCollectionName(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void handleRenameSavedCollection(collection.id);
                                  } else if (event.key === 'Escape') {
                                    setEditingCollectionId(null);
                                    setEditingCollectionName('');
                                  }
                                }}
                                className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-teal-400 focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCollectionId(null);
                                    setEditingCollectionName('');
                                  }}
                                  className="rounded-md px-2 py-1.5 text-xs text-slate-400 hover:bg-slate-800"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRenameSavedCollection(collection.id)}
                                  className="rounded-md bg-teal-400/20 px-3 py-1.5 text-xs font-semibold text-teal-100 hover:bg-teal-400/30"
                                >
                                  Save name
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleOpenSavedCollection(collection)}
                                className={`min-w-0 flex-1 truncate rounded-md px-2 py-2 text-left text-xs hover:bg-slate-800 ${collection.id === activeSavedCollectionId ? 'text-teal-200' : 'text-slate-300'}`}
                                title={`Open ${collection.name}`}
                              >
                                {collection.name}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCollectionId(collection.id);
                                  setEditingCollectionName(collection.name);
                                  setCollectionStoreError('');
                                }}
                                aria-label={`Edit name for ${collection.name}`}
                                title="Edit name"
                                className="rounded-md px-2 py-1.5 text-xs text-slate-400 hover:bg-slate-800 hover:text-teal-200"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingCollectionAction({
                                  kind: 'delete-saved',
                                  collectionId: collection.id,
                                  name: collection.name,
                                })}
                                aria-label={`Delete ${collection.name}`}
                                title="Delete collection"
                                className="rounded-md px-2 py-1.5 text-xs text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      )) : (
                        <p className="px-3 py-2 text-xs text-slate-500">No saved collections yet.</p>
                      )}
                    </div>
                  )}
                </div>
                <button
                  className="min-h-11 w-full rounded-lg bg-teal-400/10 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-teal-200 transition hover:bg-teal-400/20 disabled:opacity-50 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-4"
                  type="button"
                  onClick={handleApply}
                  disabled={!parsedPreview.length}
                >
                Load {parsedPreview.length ? parsedPreview.length : ''} Cards
              </button>
              <button
                className="min-h-11 w-full rounded-lg border border-slate-200/20 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-4"
                type="button"
                onClick={handleCopyMmkrCommand}
                title="Copy $mmkr-a+i-s"
              >
                <span className="sm:hidden">
                  {mmkrCopyLabel === 'Copy $mmkr-a+i-s' ? 'Copy command' : mmkrCopyLabel}
                </span>
                <span className="hidden sm:inline">{mmkrCopyLabel}</span>
              </button>
              <button
                className="min-h-11 w-full rounded-lg border border-slate-200/20 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 disabled:opacity-50 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-4"
                type="button"
                onClick={handleClear}
                disabled={!rawInput.length}
              >
                Clear
              </button>
              <span className="col-span-2 self-center text-xs text-slate-500 sm:col-span-1">
                {parsedPreview.length ? `${parsedPreview.length} cards ready` : 'Paste your list to preview'}
              </span>
            </div>
            {collectionStoreError && (
              <p role="alert" className="text-xs text-rose-300">{collectionStoreError}</p>
            )}
          </div>
        </section>

        {hasLoaded && (
          <section className="mt-8 rounded-xl border border-slate-200/10 bg-slate-900/30 p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h3 className="text-sm font-bold uppercase tracking-widest text-slate-200">Loaded Entries</h3>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
                <button
                  type="button"
                  onClick={handleToggleDivorceMode}
                  className={`min-h-11 w-full rounded-lg px-2 py-2 text-xs leading-tight font-semibold uppercase tracking-wide transition sm:min-h-9 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px] ${isDivorceMode ? 'bg-purple-500/20 text-purple-200 border border-purple-300/40' : 'border border-slate-200/20 text-slate-300 hover:border-slate-200/40'}`}
                >
                  {isDivorceMode ? 'Cancel divorce mode' : 'Divorce mode'}
                </button>
                <button
                  type="button"
                  onClick={handleToggleTradeMode}
                  className={`min-h-11 w-full rounded-lg px-2 py-2 text-xs leading-tight font-semibold uppercase tracking-wide transition sm:min-h-9 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px] ${isTradeMode ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-300/40' : 'border border-slate-200/20 text-slate-300 hover:border-slate-200/40'}`}
                >
                  {isTradeMode ? 'Cancel trade mode' : 'Trade mode'}
                </button>
                <button
                  type="button"
                  onClick={handleExport}
                  className="min-h-11 w-full rounded-lg bg-teal-400/10 px-2 py-2 text-xs leading-tight font-semibold uppercase tracking-wide text-teal-200 transition hover:bg-teal-400/20 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                >
                  Export $sm
                </button>
                {isSingleSmTooLong && (
                  <button
                    type="button"
                    onClick={handleExportSplit}
                    className="min-h-11 w-full rounded-lg border border-amber-300/40 bg-amber-400/10 px-2 py-2 text-xs leading-tight font-semibold uppercase tracking-wide text-amber-200 transition hover:bg-amber-400/20 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                    title="$sm exceeds 2000 characters — split into $sm + $smpos"
                  >
                    Split $sm / $smpos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setUseCompactGrid((prev) => !prev)}
                  className="min-h-11 w-full rounded-lg border border-slate-200/20 px-2 py-2 text-xs leading-tight font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 sm:min-h-9 sm:w-auto sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                >
                  {useCompactGrid ? 'Normal size' : 'Smaller images'}
                </button>
                <span className="col-span-2 self-center text-xs text-slate-500 sm:col-span-1">{entries.length} total</span>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p className="text-xs text-slate-500">
                {isDivorceMode ? 'Click cards to select for divorce.' : isTradeMode ? 'Click cards to select for trade.' : 'Drag cards to reorder.'}
              </p>
              {isDivorceMode && (
                <>
                  <span className="text-xs text-purple-200">{selectedForDivorce.length} selected</span>
                  <label className="flex min-h-11 items-center gap-2 text-xs text-slate-300 sm:min-h-9">
                    <input
                      type="checkbox"
                      checked={removeDivorcedFromCollection}
                      onChange={(event) => setRemoveDivorcedFromCollection(event.target.checked)}
                      className="h-4 w-4 accent-purple-400"
                    />
                    Remove divorced cards from collection
                  </label>
                  <button
                    type="button"
                    onClick={handleFinalizeDivorce}
                    disabled={!selectedForDivorce.length}
                    className="min-h-11 rounded-lg bg-purple-500/20 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-purple-100 transition hover:bg-purple-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                  >
                    Done ($divorce)
                  </button>
                </>
              )}
              {isTradeMode && (
                <>
                  <span className="text-xs text-slate-400">Using placeholder: &ldquo;recipient&rdquo;</span>
                  <span className="text-xs text-emerald-200">{selectedForTrade.length} selected</span>
                  <button
                    type="button"
                    onClick={handleFinalizeTrade}
                    disabled={!selectedForTrade.length}
                    className="min-h-11 rounded-lg bg-emerald-500/20 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-emerald-100 transition hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                  >
                    Done ($trade)
                  </button>
                </>
              )}
            </div>
            {exportOutput && (
              <div className="mt-3 rounded-lg border border-slate-200/10 bg-slate-950/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Export Output</p>
                  <button
                    type="button"
                    onClick={handleCopyExport}
                    className="min-h-10 rounded-lg border border-slate-200/20 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 sm:min-h-8 sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                  >
                    {copyLabel}
                  </button>
                </div>
                <textarea
                  readOnly
                  value={exportOutput}
                  className="mt-2 min-h-[72px] w-full rounded-md border border-slate-700/60 bg-slate-900/60 px-3 py-2 text-xs text-slate-200 focus:outline-none"
                />
              </div>
            )}
            {splitOutputs.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-300/20 bg-slate-950/40 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-300">Split Export — {splitOutputs.length} commands</p>
                <p className="mt-1 text-[10px] text-slate-500">Paste each command separately into Discord.</p>
                <div className="mt-3 flex flex-col gap-3">
                  {splitOutputs.map((cmd, i) => (
                    <div key={i}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                          {i === 0 ? '$sm' : `$smpos (part ${i + 1})`}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(cmd);
                              setSplitCopyLabels((prev) => prev.map((l, j) => j === i ? 'Copied' : l));
                              window.setTimeout(() => setSplitCopyLabels((prev) => prev.map((l, j) => j === i ? 'Copy' : l)), 1200);
                            } catch {
                              setSplitCopyLabels((prev) => prev.map((l, j) => j === i ? 'Failed' : l));
                              window.setTimeout(() => setSplitCopyLabels((prev) => prev.map((l, j) => j === i ? 'Copy' : l)), 1200);
                            }
                          }}
                          className="min-h-10 rounded-lg border border-slate-200/20 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-slate-200/40 sm:min-h-8 sm:rounded-full sm:px-3 sm:py-1 sm:text-[10px]"
                        >
                          {splitCopyLabels[i] ?? 'Copy'}
                        </button>
                      </div>
                      <textarea
                        readOnly
                        value={cmd}
                        className="mt-1.5 min-h-[56px] w-full rounded-md border border-slate-700/60 bg-slate-900/60 px-3 py-2 text-xs text-slate-200 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <ol
              className={`mt-4 grid ${useCompactGrid ? 'grid-cols-4 gap-1.5 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12' : 'grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8'}`}
            >
              {entries.map((entry, index) => (
                <li
                  key={entry.id}
                  data-entry-index={index}
                  onPointerDown={(event) => handlePointerDown(index, entry, event)}
                  onClick={() => {
                    handleToggleDivorceSelection(entry.id);
                    handleToggleTradeSelection(entry.id);
                  }}
                  className={`overflow-hidden rounded-md border bg-slate-900/50 select-none transition ${draggedIndex === index ? 'opacity-40 border-teal-400/60' : 'border-slate-700/70'} ${dragOverIndex === index && draggedIndex !== index ? 'ring-1 ring-teal-300/70' : ''} ${isDivorceMode || isTradeMode ? 'cursor-pointer' : 'cursor-grab'} ${selectedForDivorce.includes(entry.id) ? 'ring-2 ring-purple-300 border-purple-300/70' : ''} ${selectedForTrade.includes(entry.id) ? 'ring-2 ring-emerald-300 border-emerald-300/70' : ''}`}
                >
                  <div className="relative aspect-[2/3] w-full bg-slate-800/60">
                    <button
                      type="button"
                      data-drag-handle
                      aria-label={`Drag ${entry.name} to reorder`}
                      title={`Drag ${entry.name} to reorder`}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        handlePointerDown(index, entry, event);
                      }}
                      className="absolute left-1.5 top-1.5 z-10 flex min-h-11 min-w-11 touch-none items-center justify-center rounded-md bg-black/70 text-slate-100 sm:hidden"
                    >
                      <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-4 w-4">
                        <circle cx="5" cy="4" r="1.25" />
                        <circle cx="11" cy="4" r="1.25" />
                        <circle cx="5" cy="8" r="1.25" />
                        <circle cx="11" cy="8" r="1.25" />
                        <circle cx="5" cy="12" r="1.25" />
                        <circle cx="11" cy="12" r="1.25" />
                      </svg>
                    </button>
                    {entry.imageUrl ? (
                      <img
                        src={getImageUrl(entry.imageUrl)}
                        alt={entry.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-slate-500">
                        No image
                      </div>
                    )}
                    <div className="absolute right-1.5 top-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-100">
                      #{index + 1}
                    </div>
                    {useCompactGrid && (
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1 pt-3 text-[10px] font-medium text-slate-100" title={entry.name}>
                        {entry.claimRank && (
                          <div className="text-[9px] font-semibold text-slate-300">Claim #{entry.claimRank}</div>
                        )}
                        {entry.kakera && (
                          <div className="text-[9px] font-semibold text-teal-200">{entry.kakera} ka</div>
                        )}
                        <div className="truncate">{entry.name}</div>
                      </div>
                    )}
                  </div>
                  {!useCompactGrid && (
                    <div className="px-2 py-1.5 text-xs font-medium text-slate-200" title={entry.name}>
                      {entry.claimRank && (
                        <div className="text-[10px] font-semibold text-slate-300">Claim #{entry.claimRank}</div>
                      )}
                      {entry.kakera && (
                        <div className="text-[10px] font-semibold text-teal-200">{entry.kakera} ka</div>
                      )}
                      <div className="truncate">{entry.name}</div>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
          </>
        )}
      </div>
    </div>
  );
}
