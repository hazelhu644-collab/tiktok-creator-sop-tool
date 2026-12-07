/**
 * Running the sync cycle from React, without letting it chase its own tail.
 *
 * The loop to avoid: a cycle finishes, writes merged rows into state, that
 * state change looks like an edit, which schedules another cycle, for ever.
 * The guard is a content fingerprint taken *after* applying a result — a cycle
 * is only scheduled when what this browser holds no longer matches what it
 * last agreed on, so a quiet app makes no requests beyond its poll.
 *
 * Everything is a ref rather than a dependency because a cycle in flight must
 * read the newest state when it lands, not the state it started with. A
 * dependency array would instead restart the effect on every keystroke.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import type { Campaign, CreatorRow } from "../types";
import type { Team } from "../team";
import { fingerprint } from "./merge";
import {
  adoptCloudAsStart,
  runSyncCycle,
  saveSyncBase,
  uploadLocalAsStart,
  type SyncCycleInput,
  type SyncCycleResult,
  type SyncStatus,
} from "./cloudSync";
import type { CloudTeamRef } from "./teamCloud";

/** How long to sit still after an edit before pushing it. */
const PUSH_DELAY_MS = 4000;
/** How often to look for what the rest of the team did. */
const POLL_MS = 60_000;

const OFF: SyncStatus = { state: "off", message: "未开启云端同步" };

export type CloudSyncArgs = {
  /** Signed in, not the demo, and accounts are configured. */
  enabled: boolean;
  userId: string;
  email: string;
  /** Whether this account's plan lets it open a team of its own. */
  canOwnTeam: boolean;
  team: Team;
  rows: CreatorRow[];
  campaigns: Campaign[];
  /** Adopt whatever the cycle produced. Called at most once per cycle. */
  apply: (result: SyncCycleResult) => void;
};

export type CloudSync = {
  status: SyncStatus;
  /** The cloud team, once one is known. */
  teamRef: CloudTeamRef | null;
  syncNow: () => void;
  /** Answers to the first-run question; both are one-way and explicit. */
  uploadLocal: () => void;
  adoptCloud: () => void;
};

export function useCloudSync(args: CloudSyncArgs): CloudSync {
  const [status, setStatus] = useState<SyncStatus>(OFF);
  const [teamRef, setTeamRef] = useState<CloudTeamRef | null>(null);

  const latest = useRef(args);
  // Declared before every effect that reads it, so the newest props are in
  // place before a cycle starts. Assigning during render is what React tells
  // you not to do, and it is also wrong here — a cycle in flight would read a
  // ref that a re-render had already moved on.
  useEffect(() => {
    latest.current = args;
  });

  const running = useRef(false);
  /** What this browser held when the last cycle finished. */
  const settled = useRef("");
  const timer = useRef<number | null>(null);

  const snapshot = useCallback((): SyncCycleInput => {
    const current = latest.current;
    return {
      userId: current.userId,
      email: current.email,
      canOwnTeam: current.canOwnTeam,
      team: current.team,
      rows: current.rows,
      campaigns: current.campaigns,
      now: new Date().toISOString(),
    };
  }, []);

  const localFingerprint = useCallback(() => {
    const current = latest.current;
    return fingerprint([current.rows, current.campaigns, current.team.members]);
  }, []);

  const finish = useCallback(
    (result: SyncCycleResult) => {
      if (result.teamRef) setTeamRef(result.teamRef);
      if (result.base) saveSyncBase(result.base);
      latest.current.apply(result);
      setStatus(result.status);
      // Taken after applying, so the state this produced does not read as a
      // fresh edit on the next tick.
      settled.current = localFingerprint();
    },
    [localFingerprint],
  );

  const run = useCallback(
    async (
      cycle: (input: SyncCycleInput) => Promise<SyncCycleResult> = runSyncCycle,
    ) => {
      if (running.current || !latest.current.enabled) return;

      running.current = true;
      setStatus((current) =>
        current.state === "synced"
          ? current
          : { state: "syncing", message: "正在同步…" },
      );

      try {
        finish(await cycle(snapshot()));
      } catch (error) {
        setStatus({
          state: "error",
          message: error instanceof Error ? error.message : "同步失败。",
        });
      } finally {
        running.current = false;
      }
    },
    [finish, snapshot],
  );

  const syncNow = useCallback(() => void run(), [run]);

  // First cycle, and the poll that brings in what other people did.
  useEffect(() => {
    if (!args.enabled) return;

    void run();
    const interval = window.setInterval(() => void run(), POLL_MS);
    return () => window.clearInterval(interval);
  }, [args.enabled, run]);

  // Push local edits, once they stop arriving.
  useEffect(() => {
    if (!args.enabled) return;
    // A browser waiting on the first-run question must not push anything: the
    // whole point of that question is that nobody has decided yet.
    if (status.state === "needs-choice") return;
    if (localFingerprint() === settled.current) return;

    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void run(), PUSH_DELAY_MS);

    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  });

  const uploadLocal = useCallback(() => {
    if (!teamRef) return;
    void run((input) => uploadLocalAsStart(input, teamRef));
  }, [run, teamRef]);

  const adoptCloud = useCallback(() => {
    if (!teamRef) return;
    void run((input) => adoptCloudAsStart(input, teamRef));
  }, [run, teamRef]);

  return {
    // Derived rather than stored, so turning sync off needs no state write and
    // a stale status cannot outlive the thing that produced it.
    status: args.enabled ? status : OFF,
    teamRef,
    syncNow,
    uploadLocal,
    adoptCloud,
  };
}
