import React, { useCallback, useEffect, useState } from 'react';
import { PortalNav } from '../components/PortalNav';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabaseClient';
import {
  Archive,
  Bookmark,
  Download,
  PlusCircle,
  Star,
  StickyNote,
  Trash2,
} from 'lucide-react';

interface SavedMission {
  id: string;
  title: string;
  scenarioId: string;
  simTimeLabel: string;
  fulfillmentPct: number;
  activeConvoys: number;
  reroutesExecuted: number;
  populationServed: number;
  isFavourite: boolean;
  isArchived: boolean;
  createdAt: string;
}

interface FieldNote {
  id: string;
  scenarioId: string;
  noteText: string;
  noteType: string;
  createdAt: string;
}

/** Saved mission snapshots repository, bookmarking, and field operations logs page. */
export const HistoryPage: React.FC = () => {
  const { apiFetch, user } = useAuth();
  const [missions, setMissions] = useState<SavedMission[]>([]);
  const [notes, setNotes] = useState<FieldNote[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'FAV' | 'ARCHIVED'>('ALL');
  const [newTitle, setNewTitle] = useState('');
  const [newNote, setNewNote] = useState('');

  const loadAll = useCallback(async () => {
    const [mRes, nRes] = await Promise.all([
      apiFetch('/api/v1/missions'),
      apiFetch('/api/v1/notes'),
    ]);
    if (mRes.ok) setMissions((await mRes.json()) as SavedMission[]);
    if (nRes.ok) setNotes((await nRes.json()) as FieldNote[]);
  }, [apiFetch]);

  useEffect(() => {
    let active = true;
    void Promise.all([apiFetch('/api/v1/missions'), apiFetch('/api/v1/notes')])
      .then(async ([mRes, nRes]) => {
        if (!active) return;
        if (mRes.ok) setMissions((await mRes.json()) as SavedMission[]);
        if (nRes.ok) setNotes((await nRes.json()) as FieldNote[]);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiFetch]);

  // Subscribe to Supabase Realtime updates scoped to current user's missions
  useEffect(() => {
    if (!supabase || !user || user.mode !== 'SUPABASE') return;
    const channel = supabase
      .channel(`missions-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'missions',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadAll();
        }
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [user, loadAll]);

  const handleSaveSnapshot = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim() || `Operation Snapshot ${new Date().toLocaleTimeString()}`;
    const res = await apiFetch('/api/v1/missions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
    if (res.ok) {
      const created = (await res.json()) as SavedMission;
      setMissions((prev) => [created, ...prev]);
      setNewTitle('');
    }
  };

  const toggleMissionFlag = async (id: string, patch: { isFavourite?: boolean; isArchived?: boolean }) => {
    const res = await apiFetch(`/api/v1/missions/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const updated = (await res.json()) as SavedMission;
      setMissions((prev) => prev.map((m) => (m.id === id ? updated : m)));
    }
  };

  const deleteMission = async (id: string) => {
    const res = await apiFetch(`/api/v1/missions/${id}`, { method: 'DELETE' });
    if (res.ok) setMissions((prev) => prev.filter((m) => m.id !== id));
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newNote.trim().length < 2) return;
    const res = await apiFetch('/api/v1/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scenarioId: 'coastal-cyclone',
        noteText: newNote.trim(),
        noteType: 'tactical',
      }),
    });
    if (res.ok) {
      const created = (await res.json()) as FieldNote;
      setNotes((prev) => [created, ...prev]);
      setNewNote('');
    }
  };

  const deleteNote = async (id: string) => {
    const res = await apiFetch(`/api/v1/notes/${id}`, { method: 'DELETE' });
    if (res.ok) setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const visibleMissions = missions.filter((m) => {
    if (filter === 'FAV') return m.isFavourite && !m.isArchived;
    if (filter === 'ARCHIVED') return m.isArchived;
    return !m.isArchived;
  });

  const exportMissionJson = (m: SavedMission) => {
    const blob = new Blob([JSON.stringify(m, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pathweave-mission-${m.scenarioId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PortalNav />
      <main id="main-content" tabIndex={-1} className="max-w-7xl mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Saved Mission Snapshots */}
        <section className="lg:col-span-7 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-lg font-bold text-white flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-cyan-400" />
                Saved Operations & Mission History
              </h1>
              <div className="flex items-center gap-1 text-xs">
                {(['ALL', 'FAV', 'ARCHIVED'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                      filter === f
                        ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {f === 'ALL' ? 'Active' : f === 'FAV' ? 'Favourites' : 'Archived'}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveSnapshot} className="flex gap-2">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Snapshot title (e.g. 'Cyclone Vayu Mid-Storm Detour')"
                className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Save Current State
              </button>
            </form>

            {visibleMissions.length === 0 ? (
              <div className="p-8 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                No saved mission snapshots in this view yet. Save your active swarm state above!
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleMissions.map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-100">{m.title}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {m.scenarioId} • {m.simTimeLabel} • {m.fulfillmentPct}% fulfilled •{' '}
                        {m.reroutesExecuted} reroutes • {m.populationServed.toLocaleString()} served
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleMissionFlag(m.id, { isFavourite: !m.isFavourite })}
                        title="Favourite"
                        aria-label={m.isFavourite ? `Unfavourite ${m.title}` : `Favourite ${m.title}`}
                        className={`p-1.5 rounded-lg border cursor-pointer ${
                          m.isFavourite
                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMissionFlag(m.id, { isArchived: !m.isArchived })}
                        title={m.isArchived ? 'Unarchive' : 'Archive'}
                        aria-label={m.isArchived ? `Unarchive ${m.title}` : `Archive ${m.title}`}
                        className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => exportMissionJson(m)}
                        title="Export JSON"
                        aria-label={`Export ${m.title} as JSON`}
                        className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 hover:text-white cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMission(m.id)}
                        title="Delete"
                        aria-label={`Delete mission ${m.title}`}
                        className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Commander Field Notes */}
        <section className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <StickyNote className="w-4 h-4 text-amber-400" />
              Commander Field Notes
            </h2>

            <form onSubmit={handleAddNote} className="space-y-2">
              <textarea
                rows={3}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="Log operational observation, bridge status, or depot shortage..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-xs text-slate-100"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold cursor-pointer"
              >
                Save Field Note
              </button>
            </form>

            <div className="space-y-2 max-h-[420px] overflow-y-auto">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex items-start justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="text-slate-200">{n.noteText}</div>
                    <div className="text-[10px] text-slate-500 mt-1 font-mono">
                      {new Date(n.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteNote(n.id)}
                    aria-label={`Delete note ${n.noteText.slice(0, 30)}`}
                    className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
