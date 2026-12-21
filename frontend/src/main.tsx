import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
    ArrowRight,
    ArrowUp,
    ArrowUpRight,
    Check,
    ChevronDown,
    ChevronRight,
    CircleCheck,
    Code2,
    FileText,
    LoaderCircle,
    Package,
    Play,
    Plus,
    RotateCcw,
    ShieldCheck,
    Terminal,
    TriangleAlert,
    X,
} from 'lucide-react';
import './style.css';
type J = any;
async function api(path: string, body?: J): Promise<J> {
    const res = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
        throw new Error(data.error?.message || `Request failed (${res.status})`);
    }
    return data;
}
const base = '/api/v1';
const saved = () => {
    try {
        return JSON.parse(localStorage.getItem('chatty-current') || 'null');
    } catch {
        return null;
    }
};
function App() {
    const previous = useRef(saved());
    const pack = 'commerce';
    const [principal, setPrincipal] = useState(
        previous.current?.pack === 'commerce' ? previous.current.principal : 'customer-aylin',
    );
    const [mode, setMode] = useState(previous.current?.mode || 'live');
    const [conv, setConv] = useState<J>(null);
    const [config, setConfig] = useState<J>(null);
    const [state, setState] = useState<J>(null);
    const [scenarios, setScenarios] = useState<J[]>([]);
    const [input, setInput] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [panel, setPanel] = useState(false);
    const [tab, setTab] = useState('flow');
    const [selected, setSelected] = useState('');
    const [journeyStep, setJourneyStep] = useState(0);
    const [expanded, setExpanded] = useState<number | null>(null);
    const [historyRun, setHistoryRun] = useState<J>(null);
    const bottom = useRef<HTMLDivElement>(null);
    const closeInspector = useRef<HTMLButtonElement>(null);
    const inspectorToggle = useRef<HTMLButtonElement>(null);
    const inspectorWasOpen = useRef(false);
    const [ordersOpen] = useState(() => window.matchMedia('(min-width: 821px)').matches);
    const source = useRef<EventSource | null>(null);
    const init = useRef(false);
    const active = conv?.run && ['QUEUED', 'RUNNING'].includes(conv.run.status);
    const run = historyRun || conv?.run;
    const action = conv?.action;
    const proposal = action?.status === 'PROPOSED';
    const brand = 'Northstar Shop';
    const customers: J[] = (config?.principals || []).filter(
        (p: J) => p.workspaceId === 'demo-northstar',
    );
    const customer = customers.find((p: J) => p.id === principal);
    const orders: J[] = (state?.orders || []).filter((o: J) => o.principalId === principal);
    const processing = orders.find((o: J) => o.status === 'PROCESSING' && !o.fulfillmentLocked);
    const shipped = orders.find((o: J) => o.shipmentIds.length > 0 && o.status !== 'DELIVERED');
    const refreshState = async (p = pack) => setState(await api(`${base}/demo/state?pack=${p}`));
    const restore = async (id: string) => {
        const c = await api(`${base}/conversations/${id}`);
        setConv(c);
        return c;
    };
    const connect = (rid: string, cid: string) => {
        source.current?.close();
        const ev = new EventSource(`${base}/runs/${rid}/events`);
        source.current = ev;
        ev.addEventListener('run-event', () => {
            void restore(cid);
        });
        ev.addEventListener('snapshot', (e) => {
            setConv(JSON.parse((e as MessageEvent).data));
            ev.close();
            void refreshState();
        });
        ev.onerror = () => {
            ev.close();
            void restore(cid)
                .then((c) => {
                    if (['QUEUED', 'RUNNING'].includes(c.run?.status)) {
                        setTimeout(() => connect(rid, cid), 1000);
                    } else {
                        void refreshState();
                    }
                })
                .catch((e) => setError(e.message));
        };
    };
    const begin = async (p: string, who: string, m: string, reset = false) => {
        m = config?.liveOnly ? 'live' : m;
        source.current?.close();
        setBusy(true);
        setError('');
        setHistoryRun(null);
        setInput('');
        try {
            if (reset) {
                await api(`${base}/demo/reset`, { pack: p });
            }
            await api(`${base}/demo/sessions`, { pack: p, principalId: who });
            const c = await api(`${base}/conversations`, { mode: m });
            setPrincipal(who);
            setMode(m);
            setConv(c);
            localStorage.setItem(
                'chatty-current',
                JSON.stringify({ id: c.id, pack: p, principal: who, mode: m }),
            );
            await refreshState(p);
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => {
        if (init.current) {
            return;
        }
        init.current = true;
        void (async () => {
            try {
                const settings = await api(`${base}/demo/presenter`, {});
                setConfig(settings);
                setScenarios(
                    (await api(`${base}/demo/scenarios`)).scenarios.filter(
                        (s: J) => s.workspaceId === 'demo-northstar',
                    ),
                );
                const p = previous.current;
                if (p?.pack === 'commerce' && (!settings.liveOnly || p.mode === 'live')) {
                    try {
                        const c = await restore(p.id);
                        await refreshState(p.pack);
                        if (['QUEUED', 'RUNNING'].includes(c.run?.status)) {
                            connect(c.run.id, c.id);
                        }
                        return;
                    } catch {
                        /* Reset or expired session: establish a fresh conversation. */
                    }
                }
                await begin(pack, principal, settings.defaultMode);
            } catch (e) {
                setError((e as Error).message);
            }
        })();
        return () => source.current?.close();
    }, []);
    useEffect(() => {
        bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [conv?.messages?.length, proposal]);
    useEffect(() => {
        if (!panel) {
            if (inspectorWasOpen.current) {
                inspectorToggle.current?.focus();
            }
            inspectorWasOpen.current = false;
            return;
        }
        inspectorWasOpen.current = true;
        closeInspector.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setPanel(false);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [panel]);
    const send = async (text = input) => {
        if (!text.trim() || !conv || busy || active) {
            return;
        }
        setBusy(true);
        setError('');
        setHistoryRun(null);
        setInput('');
        try {
            const r = await api(`${base}/conversations/${conv.id}/messages`, {
                text,
                clientMessageId: crypto.randomUUID(),
            });
            await restore(conv.id);
            connect(r.runId, conv.id);
        } catch (e) {
            setInput(text);
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    const decide = async (confirm: boolean) => {
        if (!action) {
            return;
        }
        setBusy(true);
        setError('');
        try {
            await api(`${base}/actions/${action.id}/${confirm ? 'confirm' : 'decline'}`, {});
            await restore(conv.id);
            await refreshState();
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    const control = async (path: string, body: J = {}) => {
        setError('');
        try {
            await api(`${base}/demo/${path}`, body);
            await refreshState();
            if (conv) {
                await restore(conv.id);
            }
        } catch (e) {
            setError((e as Error).message);
        }
    };
    const starters = [
        ...(shipped ? [['Track an order', `Where is order ${shipped.id}?`]] : []),
        ...(processing
            ? [
                  ['Change an address', `Change the delivery address for ${processing.id}.`],
                  ['Cancel an order', `Cancel order ${processing.id}.`],
              ]
            : []),
        ['Return policy', 'What is your return policy?'],
    ];
    const journey = scenarios.find((s) => s.id === selected);
    const nextStep = async () => {
        const step = journey?.steps[journeyStep];
        if (!step) {
            return;
        }
        if (step.message) {
            await send(step.message);
        } else if (step.uiAction) {
            if (step.uiAction.includes('DECLINE')) {
                await decide(false);
            } else {
                await decide(true);
            }
        } else if (step.presenterAction === 'ARM_FAULT') {
            await control('faults', { ...step, pack });
        } else if (step.presenterAction === 'ADVANCE_ORDER_TO_SHIPPED') {
            await control(`orders/${step.orderId}/advance`);
        } else if (step.presenterAction === 'RECONCILE_CURRENT_OPERATION' && action) {
            await control(`operations/${action.operationId}/reconcile?pack=${pack}`);
        }
        setJourneyStep((s) => s + 1);
    };
    const firstName = customer?.displayName?.replace(' Demo', '') || '';
    const locked = busy || active;
    return (
        <div className="app">
            <header className="topbar">
                <a className="logo" href="/" aria-label="Chatty home">
                    chatty
                </a>
                <span className="topbar-context">Northstar Shop · demo</span>
                <nav className="topbar-actions" aria-label="Demo tools">
                    <button
                        className="ghost"
                        onClick={() => void begin(pack, principal, mode, true)}
                        disabled={locked}
                    >
                        <RotateCcw size={14} />
                        <span className="label">Reset demo</span>
                    </button>
                    <button
                        ref={inspectorToggle}
                        className={`ghost ${panel ? 'is-on' : ''}`}
                        aria-expanded={panel}
                        aria-controls="demo-inspector"
                        onClick={() => setPanel(!panel)}
                    >
                        <Terminal size={14} />
                        <span className="label">Inspector</span>
                    </button>
                    <a className="ghost" href="/swagger-ui.html" target="_blank" rel="noreferrer">
                        <Code2 size={14} />
                        <span className="label">API</span>
                        <ArrowUpRight size={12} className="muted" />
                    </a>
                </nav>
            </header>
            <div className="workspace">
                <aside className="sidebar" aria-label="Demo customer">
                    <div className="sidebar-section">
                        <h2 className="eyebrow">Chat as</h2>
                        <div className="customer-list">
                            {customers.map((p: J) => (
                                <button
                                    key={p.id}
                                    className="customer"
                                    aria-pressed={principal === p.id}
                                    disabled={locked || !conv}
                                    onClick={() => void begin(pack, p.id, mode)}
                                >
                                    <span className="avatar" aria-hidden="true">
                                        {p.displayName.charAt(0)}
                                    </span>
                                    <span className="customer-text">
                                        <strong>{p.displayName.replace(' Demo', '')}</strong>
                                        <small>{p.demoLabel}</small>
                                    </span>
                                </button>
                            ))}
                        </div>
                        <p className="hint">Switching customer starts a new chat.</p>
                    </div>
                    <div className="sidebar-section profile">
                        <p className="profile-email">{customer?.email}</p>
                        <p className="profile-note">{customer?.demoSummary}</p>
                    </div>
                    <details className="sidebar-section orders" open={ordersOpen}>
                        <summary>
                            <h2 className="eyebrow">Orders</h2>
                            <span className="count">{orders.length}</span>
                            <ChevronDown size={14} className="chevron" />
                        </summary>
                        <CustomerOrders orders={orders} shipments={state?.shipments || []} />
                    </details>
                    {config && !config.liveOnly && (
                        <label className="sidebar-section mode-control">
                            <span className="eyebrow">Model</span>
                            <select
                                value={mode}
                                disabled={locked}
                                onChange={(e) => void begin(pack, principal, e.target.value)}
                            >
                                <option value="live">Live AI</option>
                                <option value="scripted">Scripted rehearsal</option>
                            </select>
                        </label>
                    )}
                </aside>
                <main className="chat">
                    <div className="chat-header">
                        <div>
                            <h1>Northstar Shop support</h1>
                            <p>
                                Chatting as {firstName || '…'}
                                <span aria-hidden="true"> · </span>
                                {mode === 'scripted' ? 'Scripted rehearsal' : 'Live AI'}
                            </p>
                        </div>
                        <button
                            className="ghost bordered"
                            disabled={locked}
                            onClick={() => void begin(pack, principal, mode)}
                        >
                            <Plus size={14} /> New chat
                        </button>
                    </div>
                    <div className="messages" aria-live="polite">
                        <div className="column">
                            {!conv?.messages?.length ? (
                                <div className="welcome">
                                    <h2>
                                        {firstName
                                            ? `Hi ${firstName}, how can we help?`
                                            : 'How can we help?'}
                                    </h2>
                                    <p>
                                        Ask about any order on the left, or start with one of these.
                                    </p>
                                    <ul className="suggestions">
                                        {starters.map(([label, prompt]) => (
                                            <li key={label}>
                                                <button
                                                    disabled={locked || !conv}
                                                    onClick={() => void send(prompt)}
                                                >
                                                    <span>
                                                        <strong>{label}</strong>
                                                        <small>{prompt}</small>
                                                    </span>
                                                    <ArrowUp size={14} className="send-hint" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : (
                                <div className="thread">
                                    {conv.messages.map((m: J) => (
                                        <div className={`message ${m.role}`} key={m.id}>
                                            <div className="message-meta">
                                                {m.role === 'user' ? 'You' : brand}
                                            </div>
                                            <div className="bubble">{m.text}</div>
                                            {m.sources?.map((s: J) => (
                                                <details className="source" key={s.id}>
                                                    <summary>
                                                        <FileText size={12} />
                                                        {s.title}
                                                        <span className="muted">v{s.version}</span>
                                                    </summary>
                                                    <p>{s.content}</p>
                                                    <code>{s.id}</code>
                                                </details>
                                            ))}
                                        </div>
                                    ))}
                                    {(conv.run?.outputs || [])
                                        .flatMap((o: J) => o.result.shipments || [])
                                        .map((s: J) => (
                                            <div className="card shipment" key={s.id}>
                                                <Package size={16} className="muted" />
                                                <div>
                                                    <strong>
                                                        {sentence(s.status.replaceAll('_', ' '))}
                                                    </strong>
                                                    <p>
                                                        {s.carrier || 'Awaiting carrier'} ·{' '}
                                                        <code>{s.trackingReference || s.id}</code>
                                                    </p>
                                                    <small>
                                                        {s.estimatedDeliveryAt
                                                            ? `Estimated ${new Date(s.estimatedDeliveryAt).toLocaleString('en-GB', { timeZone: 'Europe/Istanbul', dateStyle: 'medium', timeStyle: 'short' })} (Istanbul)`
                                                            : 'Delivery estimate unavailable'}
                                                    </small>
                                                </div>
                                            </div>
                                        ))}
                                    {action && (
                                        <ActionCard
                                            action={action}
                                            proposal={proposal}
                                            busy={busy}
                                            decide={decide}
                                        />
                                    )}
                                    {active && (
                                        <div className="progress" role="status">
                                            <LoaderCircle className="spin" size={14} />
                                            <span>
                                                {conv.run?.status === 'QUEUED'
                                                    ? 'Waiting for the current live request to finish…'
                                                    : mode === 'live'
                                                      ? 'Working on your request…'
                                                      : 'Checking the simulated business records…'}
                                            </span>
                                            <button
                                                className="link"
                                                onClick={() =>
                                                    void api(
                                                        `${base}/runs/${conv.run.id}/stop`,
                                                        {},
                                                    ).then(() => restore(conv.id))
                                                }
                                            >
                                                Stop
                                            </button>
                                        </div>
                                    )}
                                    <div ref={bottom} />
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="composer-wrap">
                        <div className="column">
                            {error && (
                                <div className="error" role="alert">
                                    <TriangleAlert size={15} />
                                    <span>{error}</span>
                                    <button
                                        className="icon"
                                        aria-label="Dismiss error"
                                        onClick={() => setError('')}
                                    >
                                        <X size={14} />
                                    </button>
                                </div>
                            )}
                            <form
                                className="composer"
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    void send();
                                }}
                            >
                                <label className="sr-only" htmlFor="message">
                                    Message the assistant
                                </label>
                                <textarea
                                    id="message"
                                    rows={1}
                                    placeholder={
                                        mode === 'live'
                                            ? `Message ${brand}…`
                                            : 'Pick a suggestion · switch to Live AI to type freely'
                                    }
                                    value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    maxLength={4000}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && !e.shiftKey) {
                                            e.preventDefault();
                                            void send();
                                        }
                                    }}
                                />
                                <button
                                    className="send"
                                    aria-label="Send message"
                                    disabled={!input.trim() || locked || !conv}
                                >
                                    <ArrowUp size={16} />
                                </button>
                            </form>
                            <p className="composer-note">
                                Changes to an order only happen after you confirm them. Synthetic
                                data, no real orders or payments.
                            </p>
                        </div>
                    </div>
                </main>
            </div>
            {panel && (
                <aside className="sheet" id="demo-inspector" aria-label="Inspector">
                    <div className="sheet-header">
                        <h2>Inspector</h2>
                        <button
                            ref={closeInspector}
                            className="icon"
                            aria-label="Close inspector"
                            onClick={() => setPanel(false)}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="tabs" role="tablist">
                        {[
                            ['flow', 'Execution'],
                            ['state', 'Records'],
                            ['demo', 'Journeys'],
                            ['history', 'History'],
                        ].map(([id, label]) => (
                            <button
                                key={id}
                                role="tab"
                                aria-selected={tab === id}
                                onClick={() => setTab(id)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <div className="sheet-body">
                        {tab === 'flow' ? (
                            <>
                                <div className="flow-info">
                                    <strong>
                                        {run ? sentence(run.status.replaceAll('_', ' ')) : 'Ready'}
                                    </strong>
                                    <span className="muted">
                                        {run
                                            ? `${run.toolCalls} tool call${run.toolCalls === 1 ? '' : 's'} · ${run.activeMs || 0} ms`
                                            : 'Waiting for the first message'}
                                    </span>
                                </div>
                                {!run ? (
                                    <p className="empty">
                                        Send a message to see tool calls and their results here.
                                    </p>
                                ) : (
                                    <ol className="timeline">
                                        {run.events?.map((e: J, i: number) => (
                                            <li
                                                className={e.type === 'error' ? 'failed' : ''}
                                                key={e.id}
                                            >
                                                <span className="node" aria-hidden="true">
                                                    {e.type === 'error' ? (
                                                        <TriangleAlert size={12} />
                                                    ) : e.type === 'confirmation' ? (
                                                        <ShieldCheck size={12} />
                                                    ) : (
                                                        <Check size={12} />
                                                    )}
                                                </span>
                                                <div>
                                                    <button
                                                        className="event-toggle"
                                                        aria-expanded={expanded === i}
                                                        onClick={() =>
                                                            setExpanded(expanded === i ? null : i)
                                                        }
                                                    >
                                                        <span>{e.title}</span>
                                                        <ChevronDown size={13} />
                                                    </button>
                                                    <p>
                                                        {new Date(e.at).toLocaleTimeString('en-GB')}{' '}
                                                        · {e.type}
                                                    </p>
                                                    {expanded === i && (
                                                        <pre>
                                                            {JSON.stringify(e.detail, null, 2)}
                                                        </pre>
                                                    )}
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                )}
                                <dl className="meta">
                                    <div>
                                        <dt>Scenario pack</dt>
                                        <dd>{pack} v1.0.0</dd>
                                    </div>
                                    <div>
                                        <dt>Model</dt>
                                        <dd>
                                            {mode === 'scripted'
                                                ? 'Scripted rehearsal'
                                                : 'Live Gemini'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt>Policy & tool schema</dt>
                                        <dd>v1.0.0</dd>
                                    </div>
                                    <div>
                                        <dt>Provider usage</dt>
                                        <dd>
                                            {run?.usage?.totalTokenCount
                                                ? `${run.usage.totalTokenCount} tokens`
                                                : 'Not reported'}
                                        </dd>
                                    </div>
                                    {run && (
                                        <div>
                                            <dt>Run</dt>
                                            <dd>
                                                <code>{run.id.slice(0, 19)}</code>
                                            </dd>
                                        </div>
                                    )}
                                </dl>
                            </>
                        ) : tab === 'state' ? (
                            <>
                                <div className="group-heading">
                                    <h3>Orders</h3>
                                    <button
                                        className="icon"
                                        title="Refresh records"
                                        aria-label="Refresh records"
                                        onClick={() => void refreshState()}
                                    >
                                        <RotateCcw size={13} />
                                    </button>
                                </div>
                                {state?.orders?.map((o: J) => (
                                    <details className="record" key={o.id}>
                                        <summary>
                                            <code>{o.id}</code>
                                            <StatusLabel status={o.status} />
                                            <span className="muted push">v{o.version}</span>
                                        </summary>
                                        <p>{o.items.map((i: J) => i.name).join(', ')}</p>
                                        <Address value={o.deliveryAddress} />
                                        <div className="record-footer">
                                            <span className="muted">{o.refundStatus}</span>
                                            <button
                                                className="link"
                                                onClick={() =>
                                                    void control(`orders/${o.id}/advance`)
                                                }
                                            >
                                                Advance to shipped
                                            </button>
                                        </div>
                                    </details>
                                ))}
                                {['supportTickets', 'actions'].map((k) => (
                                    <div key={k}>
                                        <div className="group-heading">
                                            <h3>{sentence(k.replace(/([A-Z])/g, ' $1'))}</h3>
                                            <span className="count">{state?.[k]?.length || 0}</span>
                                        </div>
                                        {state?.[k]?.map((r: J) => (
                                            <details className="record" key={r.id}>
                                                <summary>
                                                    <code>{r.id.slice(0, 14)}</code>
                                                    <StatusLabel status={r.status} />
                                                </summary>
                                                <pre>{JSON.stringify(r, null, 2)}</pre>
                                                {r.status === 'UNKNOWN' && (
                                                    <button
                                                        className="primary"
                                                        onClick={() =>
                                                            void control(
                                                                `operations/${r.operationId}/reconcile?pack=${pack}`,
                                                            )
                                                        }
                                                    >
                                                        Reconcile authoritative outcome
                                                    </button>
                                                )}
                                            </details>
                                        ))}
                                    </div>
                                ))}
                            </>
                        ) : tab === 'history' ? (
                            <>
                                <div className="group-heading">
                                    <h3>Saved runs</h3>
                                    <span className="count">{state?.runs?.length || 0}</span>
                                </div>
                                {state?.runs
                                    ?.slice()
                                    .reverse()
                                    .map((r: J) => (
                                        <button
                                            className="row"
                                            key={r.id}
                                            onClick={() => {
                                                setHistoryRun(r);
                                                setTab('flow');
                                            }}
                                        >
                                            <span>
                                                <strong>
                                                    {sentence(r.status.replaceAll('_', ' '))}
                                                </strong>
                                                <small>
                                                    {new Date(r.createdAt).toLocaleString('en-GB')}{' '}
                                                    · {r.mode}
                                                </small>
                                            </span>
                                            <ChevronRight size={14} className="muted" />
                                        </button>
                                    ))}
                                {!state?.runs?.length && (
                                    <p className="empty">No saved runs yet.</p>
                                )}
                            </>
                        ) : (
                            <>
                                <label className="field">
                                    <span>Journey</span>
                                    <select
                                        value={selected}
                                        onChange={(e) => {
                                            setSelected(e.target.value);
                                            setJourneyStep(0);
                                        }}
                                    >
                                        <option value="">Choose one of {scenarios.length}…</option>
                                        {scenarios.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {sentence(s.id.replaceAll('-', ' '))}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                {journey && (
                                    <div className="journey">
                                        <p className="muted">
                                            Start from fresh fixtures, then run each step. Every
                                            confirmation is explicit.
                                        </p>
                                        <button
                                            className="ghost bordered"
                                            disabled={locked}
                                            onClick={() => {
                                                setJourneyStep(0);
                                                void begin(pack, journey.principalId, mode, true);
                                            }}
                                        >
                                            <RotateCcw size={13} /> Prepare journey
                                        </button>
                                        <ol className="steps">
                                            {journey.steps.map((s: J, i: number) => (
                                                <li
                                                    className={i < journeyStep ? 'done' : ''}
                                                    key={i}
                                                >
                                                    <span className="step-no">
                                                        {i < journeyStep ? (
                                                            <Check size={11} />
                                                        ) : (
                                                            i + 1
                                                        )}
                                                    </span>
                                                    <span>
                                                        {s.message ||
                                                            sentence(
                                                                (
                                                                    s.uiAction ||
                                                                    s.presenterAction ||
                                                                    ''
                                                                )
                                                                    .replaceAll('_', ' ')
                                                                    .toLowerCase(),
                                                            )}
                                                    </span>
                                                </li>
                                            ))}
                                        </ol>
                                        <button
                                            className="primary"
                                            disabled={
                                                locked ||
                                                journeyStep >= journey.steps.length ||
                                                principal !== journey.principalId
                                            }
                                            onClick={() => void nextStep()}
                                        >
                                            <Play size={13} />
                                            {journeyStep >= journey.steps.length
                                                ? 'Journey complete'
                                                : 'Run next step'}
                                        </button>
                                        <details className="expected">
                                            <summary>Expected outcome</summary>
                                            <pre>{JSON.stringify(journey.expected, null, 2)}</pre>
                                        </details>
                                    </div>
                                )}
                                <div className="group-heading">
                                    <h3>Failure controls</h3>
                                </div>
                                <p className="muted small">
                                    Applies to the next call for NS-1001 (writes) or NS-1002
                                    (reads).
                                </p>
                                {[
                                    ['READ_TIMEOUT', 'Read unavailable, then retry', 'NS-1002', 2],
                                    [
                                        'WRITE_FAILURE_BEFORE_COMMIT',
                                        'Write fails before commit',
                                        'NS-1001',
                                        1,
                                    ],
                                    [
                                        'WRITE_TIMEOUT_AFTER_COMMIT',
                                        'Response lost after commit',
                                        'NS-1001',
                                        1,
                                    ],
                                ].map(([fault, label, orderId, occurrences]) => (
                                    <button
                                        className="row"
                                        key={String(fault)}
                                        disabled={pack !== 'commerce'}
                                        onClick={() =>
                                            void control('faults', {
                                                fault,
                                                orderId,
                                                occurrences,
                                                pack,
                                            })
                                        }
                                    >
                                        <span>
                                            <strong>{label}</strong>
                                            <small>{orderId}</small>
                                        </span>
                                        <span className="muted">Arm</span>
                                    </button>
                                ))}
                            </>
                        )}
                    </div>
                    <p className="sheet-footer">
                        <CircleCheck size={12} /> Application events only. No hidden model
                        reasoning.
                    </p>
                </aside>
            )}
        </div>
    );
}
function sentence(text: string) {
    const lower = text.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
}
const tones: Record<string, string> = {
    PROCESSING: 'progress',
    QUEUED: 'progress',
    RUNNING: 'progress',
    PROPOSED: 'attention',
    REQUESTED: 'progress',
    SHIPPED: 'info',
    PARTIALLY_SHIPPED: 'info',
    IN_TRANSIT: 'info',
    DELIVERED: 'ok',
    SUCCEEDED: 'ok',
    COMPLETED: 'ok',
    CONFIRMED: 'ok',
    DELAYED: 'danger',
    FAILED: 'danger',
    UNKNOWN: 'attention',
};
function StatusLabel({ status, label }: { status: string; label?: string }) {
    return (
        <span className={`status tone-${tones[status] || 'neutral'}`}>
            <span className="dot" aria-hidden="true" />
            {label || sentence(status.replaceAll('_', ' '))}
        </span>
    );
}
function ActionCard({
    action,
    proposal,
    busy,
    decide,
}: {
    action: J;
    proposal: boolean;
    busy: boolean;
    decide: (confirm: boolean) => Promise<void>;
}) {
    return (
        <section
            className={`card action ${proposal ? 'pending' : ''}`}
            aria-label="Requested change"
        >
            <header>
                <ShieldCheck size={15} />
                <strong>
                    {proposal
                        ? 'Review before we change anything'
                        : sentence(action.status.replaceAll('_', ' '))}
                </strong>
                <code className="muted">{action.operationId.slice(0, 11)}</code>
            </header>
            <p className="action-title">{action.title}</p>
            {action.before?.deliveryAddress && action.type === 'prepare_address_change' ? (
                <div className="diff">
                    <div>
                        <small>Current</small>
                        <Address value={action.before.deliveryAddress} />
                    </div>
                    <ArrowRight size={14} className="muted diff-arrow" aria-hidden="true" />
                    <div className="after">
                        <small>New</small>
                        <Address value={action.args.address} />
                    </div>
                </div>
            ) : action.type === 'prepare_cancellation' ? (
                <div className="kv">
                    <small>Order</small>
                    <span>
                        <code>{action.args.orderId}</code>
                    </span>
                    <small>Items</small>
                    <span>
                        {action.before?.items?.map((i: J) => (
                            <span className="line" key={i.sku}>
                                {i.quantity} × {i.name}
                            </span>
                        ))}
                    </span>
                </div>
            ) : (
                <div className="kv">
                    {Object.entries(action.args)
                        .filter(([k]) => k !== 'conversationSummary')
                        .map(([k, v]) => (
                            <React.Fragment key={k}>
                                <small>{sentence(k.replace(/([A-Z])/g, ' $1'))}</small>
                                <span>{String(v)}</span>
                            </React.Fragment>
                        ))}
                    {action.args.conversationSummary && (
                        <details className="summary-details">
                            <summary>Conversation summary to submit</summary>
                            {action.args.conversationSummary.map((m: J, i: number) => (
                                <p key={i}>
                                    <span className="muted">{m.role}:</span> {m.text}
                                </p>
                            ))}
                        </details>
                    )}
                </div>
            )}
            {proposal ? (
                <footer>
                    <div className="buttons">
                        <button
                            className="primary"
                            onClick={() => void decide(true)}
                            disabled={busy}
                        >
                            <Check size={14} /> Confirm
                        </button>
                        <button
                            className="ghost bordered"
                            onClick={() => void decide(false)}
                            disabled={busy}
                        >
                            Keep unchanged
                        </button>
                    </div>
                    <small>
                        Only these exact details are submitted. Expires at{' '}
                        {new Date(action.expiresAt).toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                        .
                    </small>
                </footer>
            ) : (
                <footer>
                    <small>
                        {action.status === 'UNKNOWN'
                            ? 'Outcome pending verification. Ask for support or reconcile it in the Inspector.'
                            : action.code || `Operation ${action.operationId}`}
                    </small>
                </footer>
            )}
        </section>
    );
}
function CustomerOrders({ orders, shipments }: { orders: J[]; shipments: J[] }) {
    if (!orders.length) {
        return <p className="empty">No orders for this customer.</p>;
    }
    return (
        <ul className="order-list">
            {orders.map((o: J) => {
                const shipment =
                    shipments.find((s: J) => s.orderId === o.id && s.status === 'DELAYED') ||
                    shipments.find((s: J) => s.orderId === o.id);
                const delayed = shipment?.status === 'DELAYED';
                const note =
                    o.status === 'PROCESSING'
                        ? o.fulfillmentLocked
                            ? 'Preparing for dispatch, changes locked'
                            : 'Address change or cancellation possible'
                        : delayed
                          ? 'Carrier delay, no revised date'
                          : o.status === 'PARTIALLY_SHIPPED'
                            ? 'One package in transit, one awaiting dispatch'
                            : o.status === 'CANCELLED'
                              ? 'Refund follow-up pending'
                              : '';
                return (
                    <li className="order" key={o.id}>
                        <div className="order-top">
                            <code>{o.id}</code>
                            <StatusLabel
                                status={delayed ? 'DELAYED' : o.status}
                                label={delayed ? 'Delayed' : undefined}
                            />
                        </div>
                        <p>{o.items.map((i: J) => i.name.replace('Demo ', '')).join(', ')}</p>
                        <small>
                            {o.deliveryAddress.district}, {o.deliveryAddress.city}
                            {note && <> · {note}</>}
                        </small>
                    </li>
                );
            })}
        </ul>
    );
}
function Address({ value }: { value: J }) {
    if (!value) {
        return null;
    }
    return (
        <p className="address">
            {value.line1}
            <br />
            {value.district}, {value.city} {value.postalCode}
            <br />
            {value.countryCode}
        </p>
    );
}
createRoot(document.getElementById('root')!).render(<App />);
