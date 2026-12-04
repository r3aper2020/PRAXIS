import { useEffect, useReducer } from 'react';
import { CURRENT_USER, STATUSES, PRIORITIES, label, seedRequests, type OpsRequest, type Priority, type Status, type Team } from './data';

/**
 * Demo state. Everything lives in this browser only: it is saved to
 * localStorage under one key (so a refresh keeps your changes) and never
 * sent anywhere. Reset restores the starting data. If storage is not
 * available (private browsing, blocked storage) the demo still works, it
 * just forgets on reload.
 */

const KEY = 'praxis-demo:request-manager:v1';

export interface DemoState {
  requests: OpsRequest[];
  nextNumber: number;
}

export interface NewRequest {
  title: string;
  description: string;
  team: Team;
  location: string;
  priority: Priority;
  due: string | null;
}

type Action =
  | { type: 'create'; input: NewRequest; id: string; at: string }
  | { type: 'setStatus'; id: string; status: Status; at: string }
  | { type: 'setPriority'; id: string; priority: Priority; at: string }
  | { type: 'reset'; state: DemoState };

function fresh(): DemoState {
  const requests = seedRequests();
  return { requests, nextNumber: 1001 + requests.length };
}

function load(): DemoState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (Array.isArray(parsed?.requests) && typeof parsed.nextNumber === 'number') return parsed;
    }
  } catch {
    // Unreadable or blocked storage: start fresh.
  }
  return fresh();
}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case 'create': {
      const r: OpsRequest = {
        id: action.id,
        ...action.input,
        status: 'new',
        requester: CURRENT_USER,
        assignee: null,
        created: action.at,
        updated: action.at,
        activity: [{ at: action.at, who: CURRENT_USER, text: 'Created the request' }],
      };
      return { requests: [r, ...state.requests], nextNumber: state.nextNumber + 1 };
    }
    case 'setStatus':
    case 'setPriority': {
      return {
        ...state,
        requests: state.requests.map((r) => {
          if (r.id !== action.id) return r;
          const text =
            action.type === 'setStatus'
              ? `Changed status from ${label(STATUSES, r.status)} to ${label(STATUSES, action.status)}`
              : `Changed priority from ${label(PRIORITIES, r.priority)} to ${label(PRIORITIES, action.priority)}`;
          const next = action.type === 'setStatus' ? { status: action.status } : { priority: action.priority };
          return { ...r, ...next, updated: action.at, activity: [...r.activity, { at: action.at, who: CURRENT_USER, text }] };
        }),
      };
    }
    case 'reset':
      return action.state;
  }
}

export function useDemoStore() {
  const [state, dispatch] = useReducer(reducer, undefined, load);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Storage full or blocked: the demo keeps working in memory.
    }
  }, [state]);

  const now = () => new Date().toISOString();
  return {
    state,
    create(input: NewRequest): string {
      const id = `OR-${state.nextNumber}`;
      dispatch({ type: 'create', input, id, at: now() });
      return id;
    },
    setStatus: (id: string, status: Status) => dispatch({ type: 'setStatus', id, status, at: now() }),
    setPriority: (id: string, priority: Priority) => dispatch({ type: 'setPriority', id, priority, at: now() }),
    reset() {
      try {
        window.localStorage.removeItem(KEY);
      } catch {
        // Nothing stored to remove.
      }
      dispatch({ type: 'reset', state: fresh() });
    },
  };
}
