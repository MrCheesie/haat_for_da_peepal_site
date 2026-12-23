import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import FairMap from './FairMap';
import { AcBadge } from './AcMarker';
import { buildViews, type SlotView } from '../lib/layout';
import { AREA_BY_CODE } from '../lib/map';
import { formatINR, SIZE_LABELS } from '../lib/pricing';
import {
  LARGE_SOLD_OUT_NOTE,
  LARGE_TABLES_SOLD_OUT,
  REGISTRATIONS_CLOSED,
  WHEN_WHERE,
} from '../config';
import type { PublicStall, TableSize } from '../lib/types';

interface Props {
  contactNumbers: string[];
  contactNumbersLabel?: string;
  contactEmails: string[];
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SIZES: TableSize[] = ['small', 'medium', 'large'];

type Status = 'idle' | 'loading' | 'error';

export default function BookingFlow({ contactNumbers, contactNumbersLabel, contactEmails }: Props) {
  const [stalls, setStalls] = useState<PublicStall[]>([]);
  const [status, setStatus] = useState<Status>('loading');
  const [backendDown, setBackendDown] = useState(false);
  const [email, setEmail] = useState('');
  const [size, setSize] = useState<TableSize | null>(null);
  const [selected, setSelected] = useState<SlotView | null>(null);
  const [selectedArea, setSelectedArea] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [booking, setBooking] = useState({ name: '', contact: '', selling: '' });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    tableId: number;
    area: string;
    size: TableSize;
    price: number;
  } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const emailOk = EMAIL.test(email.trim());
  const ready = emailOk && Boolean(size);
  const views = useMemo(() => buildViews(stalls, size), [stalls, size]);

  async function load(silent = false) {
    if (!silent) setStatus('loading');
    try {
      const response = await fetch('/api/stalls', { headers: { accept: 'application/json' } });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error ?? 'The map could not be loaded.');
      setStalls(data.stalls as PublicStall[]);
      // Demo data means no database behind the site, so bookings are not real.
      setBackendDown(data.source === 'demo');
      setStatus('idle');
    } catch (error) {
      setBackendDown(true);
      setMessage(error instanceof Error ? error.message : 'The map could not be loaded.');
      setStatus('error');
    }
  }

  useEffect(() => {
    if (!REGISTRATIONS_CLOSED) load();
  }, []);

  function chooseSize(next: TableSize) {
    if (next === 'large' && LARGE_TABLES_SOLD_OUT) return;
    setSize(next);
    setSelected(null);
    setConfirmed(null);
    setMessage(null);
    setHint(null);
  }

  function selectSlot(view: SlotView) {
    setConfirmed(null);
    setMessage(null);
    setSelected(view);
    setSelectedArea(view.slot.area);
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function selectArea(code: string) {
    setConfirmed(null);
    setMessage(null);
    setSelected(null);
    setSelectedArea(code);
    requestAnimationFrame(() => {
      panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function pickFromList(view: SlotView) {
    if (!ready) {
      blocked();
      return;
    }
    selectSlot(view);
  }

  function blocked() {
    if (!emailOk) setHint('Pop in your email first, then pick a table size.');
    else setHint('Pick the table size you want, then choose a spot on the map.');
  }

  async function submit(event: Event) {
    event.preventDefault();
    if (!selected || !size) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const response = await fetch('/api/reserve', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          table_id: selected.tableId,
          size,
          email: email.trim(),
          name: booking.name,
          contact: booking.contact,
          selling: booking.selling,
        }),
      });
      const data = await response.json();
      if (response.status >= 500) setBackendDown(true);
      if (!response.ok) throw new Error(data?.error ?? 'That did not go through.');
      setConfirmed({
        tableId: selected.tableId,
        area: selected.slot.area,
        size,
        price: selected.price,
      });
      setSelected(null);
      setBooking({ name: '', contact: '', selling: '' });
      await load(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not go through.');
    } finally {
      setSubmitting(false);
    }
  }

  const areaViews = selected
    ? views.filter((view) => view.slot.area === selected.slot.area)
    : [];

  // Shown whenever the database is unreachable or missing: the map may be
  // stale, so people are told to ring the organisers instead of trusting it.
  const warning = backendDown || status === 'error';

  if (REGISTRATIONS_CLOSED) {
    return (
      <section class="booking" id="book">
        <div class="booking-closed" role="status">
          <p class="eyebrow">Table registrations</p>
          <h2>Table registrations are closed</h2>
          <p class="booking-closed-note">
            Thank you to everyone who booked a table. Come along on {WHEN_WHERE.date},{' '}
            {WHEN_WHERE.time} at {WHEN_WHERE.place} and see what everyone is selling.
          </p>
          <WhenWhere />
          <PaymentNotice numbers={contactNumbers} numbersLabel={contactNumbersLabel} emails={contactEmails} />
        </div>
      </section>
    );
  }

  return (
    <section class="booking" id="book">
      {warning && (
        <div class="backend-warning" role="alert">
          <p class="backend-warning-title">
            WARNING: We might be out of space! Act quickly!
          </p>
          <p class="backend-warning-numbers">
            Call or WhatsApp to check:{' '}
            {contactNumbers.map((number, index) => (
              <span key={number}>
                {index > 0 ? (index === contactNumbers.length - 1 ? ' or ' : ', ') : ''}
                <a href={`https://wa.me/${number.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">
                  {number}
                </a>
              </span>
            ))}
          </p>
        </div>
      )}
      <div class="booking-steps">
        <div class={`step ${emailOk ? 'is-done' : 'is-active'}`}>
          <span class="step-index">1</span>
          <div class="step-body">
            <label class="step-title" for="email">
              Your email
            </label>
            <p class="step-note">We use it to send your confirmation.</p>
            <input
              id="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              placeholder="you@school.com"
              value={email}
              onInput={(event) => setEmail((event.target as HTMLInputElement).value)}
            />
            {email && !emailOk && <p class="field-error">That email does not look right.</p>}
          </div>
        </div>

        <div class={`step ${size ? 'is-done' : emailOk ? 'is-active' : ''}`}>
          <span class="step-index">2</span>
          <div class="step-body">
            <span class="step-title">Table size</span>
            <p class="step-note">
              {LARGE_TABLES_SOLD_OUT
                ? 'Pick small or medium — every big table is taken.'
                : 'Pick small, medium, or big — any free spot fits your choice.'}
            </p>
            <p class="step-note muted">Pricing is based on the location you select.</p>
            <div class="size-row">
              {SIZES.map((option) => {
                const soldOut = option === 'large' && LARGE_TABLES_SOLD_OUT;
                return (
                  <button
                    type="button"
                    key={option}
                    class={`size-button ${size === option ? 'is-chosen' : ''} ${soldOut ? 'is-sold-out' : ''}`}
                    onClick={() => chooseSize(option)}
                    disabled={!emailOk || soldOut}
                    aria-pressed={size === option}
                    aria-disabled={soldOut || undefined}
                  >
                    <strong>{SIZE_LABELS[option]}</strong>
                    {soldOut && <span>Sold out</span>}
                  </button>
                );
              })}
            </div>
            {LARGE_TABLES_SOLD_OUT && <p class="size-note">{LARGE_SOLD_OUT_NOTE}</p>}
            {!emailOk && <p class="step-note muted">Enter your email to unlock sizes.</p>}
          </div>
        </div>

        <div class={`step ${size ? 'is-active' : ''}`}>
          <span class="step-index">3</span>
          <div class="step-body">
            <span class="step-title">Pick your spot</span>
            <p class="step-note">
              {size
                ? 'Tap any available table on the map to reserve it.'
                : 'Choose a table size above to see available spots.'}
            </p>
            {hint && <p class="field-error">{hint}</p>}
          </div>
        </div>
      </div>

      {status === 'loading' && <p class="map-status">Unrolling the map…</p>}
      {status === 'error' && (
        <div class="map-status map-status--error">
          <p>{message}</p>
          <button type="button" class="ghost-button" onClick={() => load()}>
            Try again
          </button>
        </div>
      )}

      {status === 'idle' && (
        <>
          <FairMap
            views={views}
            size={size}
            selectedTableId={selected?.tableId ?? null}
            selectedArea={selectedArea}
            ready={ready}
            onSelect={selectSlot}
            onSelectArea={selectArea}
            onBlocked={blocked}
          />

          <div class="legend">
            {(
              [
                ['available', 'Available'],
                ['reserved', 'Reserved · payment pending'],
                ['bought', 'Sold out'],
              ] as const
            ).map(([state, label]) => (
              <span class="legend-item" key={state}>
                <i class={`swatch swatch--${state}`} />
                {label}
              </span>
            ))}
            <span class="legend-item">
              <AcBadge />
              Has A/C
            </span>
          </div>

          <div class="panel" ref={panelRef} aria-live="polite">
            {confirmed ? (
              <div class="panel-success">
                <h3>Table {confirmed.tableId} is yours (pending payment).</h3>
                <p>
                  {AREA_BY_CODE[confirmed.area]?.name} · {SIZE_LABELS[confirmed.size]} ·{' '}
                  {formatINR(confirmed.price)}. We have sent a confirmation to <strong>{email}</strong>. It is
                  booked under your name until payment is done.
                </p>
                <PaymentNotice numbers={contactNumbers} numbersLabel={contactNumbersLabel} emails={contactEmails} />
              </div>
            ) : selected ? (
              <div class="panel-booking">
                <div class="panel-head">
                  <div>
                    <p class="eyebrow">Table {selected.tableId}</p>
                    <h3>{AREA_BY_CODE[selected.slot.area]?.name}</h3>
                    <p class="panel-blurb">{AREA_BY_CODE[selected.slot.area]?.blurb}</p>
                  </div>
                  <div class="panel-price">
                    <strong>{formatINR(selected.price)}</strong>
                    <span>{SIZE_LABELS[selected.bookedSize ?? size ?? 'small']}</span>
                  </div>
                </div>

                {selected.state !== 'available' ? (
                  <div class="panel-taken">
                    <p>
                      This one is {selected.state === 'bought' ? 'sold out' : 'already reserved'}
                      {selected.bookedSize ? ` (${SIZE_LABELS[selected.bookedSize]})` : ''}.{' '}
                      {areaViews.filter((view) => view.state === 'available').length} other tables in{' '}
                      {selected.slot.area} are still free.
                    </p>
                    <div class="pill-row">
                      {areaViews
                        .filter((view) => view.state === 'available')
                        .slice(0, 8)
                        .map((view) => (
                          <button type="button" class="pill" key={view.tableId} onClick={() => selectSlot(view)}>
                            #{view.tableId}
                          </button>
                        ))}
                    </div>
                  </div>
                ) : (
                  <form class="book-form" onSubmit={submit}>
                    <div class="form-grid">
                      <label>
                        Name
                        <input
                          required
                          value={booking.name}
                          onInput={(event) =>
                            setBooking({ ...booking, name: (event.target as HTMLInputElement).value })
                          }
                          placeholder="Your name"
                        />
                      </label>
                      <label>
                        Phone
                        <input
                          required
                          inputmode="tel"
                          value={booking.contact}
                          onInput={(event) =>
                            setBooking({ ...booking, contact: (event.target as HTMLInputElement).value })
                          }
                          placeholder="+91 …"
                        />
                      </label>
                      <label class="form-wide">
                        What are you selling?
                        <input
                          required
                          value={booking.selling}
                          onInput={(event) =>
                            setBooking({ ...booking, selling: (event.target as HTMLInputElement).value })
                          }
                            placeholder="Handmade jewellery, candles & soap, homemade brownies…"
                        />
                      </label>
                    </div>
                    {message && <p class="field-error">{message}</p>}
                    <div class="form-actions">
                      <button type="submit" class="primary-button" disabled={submitting}>
                        {submitting ? 'Holding your table…' : `Reserve table ${selected.tableId}`}
                      </button>
                      <button type="button" class="ghost-button" onClick={() => setSelected(null)}>
                        Cancel
                      </button>
                    </div>
                    <PaymentNotice numbers={contactNumbers} numbersLabel={contactNumbersLabel} emails={contactEmails} />
                  </form>
                )}
              </div>
            ) : selectedArea && AREA_BY_CODE[selectedArea] ? (
              <AreaPanel
                area={AREA_BY_CODE[selectedArea]}
                views={views.filter((view) => view.slot.area === selectedArea)}
                size={size}
                onPick={pickFromList}
              />
            ) : (
              <div class="panel-empty">
                <h3>How this works</h3>
                <ol>
                  <li>Enter your email and pick a table size (small, medium, or big).</li>
                  <li>Prices show up on the map for every area.</li>
                  <li>Tap a table, tell us what you are selling, and we hold it for you.</li>
                  <li>Payment is settled with one of the numbers below.</li>
                </ol>
                <PaymentNotice numbers={contactNumbers} numbersLabel={contactNumbersLabel} emails={contactEmails} />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function AreaPanel({
  area,
  views,
  size,
  onPick,
}: {
  area: { code: string; name: string; blurb: string; note?: string };
  views: SlotView[];
  size: TableSize | null;
  onPick: (view: SlotView) => void;
}) {
  const free = views.filter((view) => view.state === 'available');
  const reserved = views.filter((view) => view.state === 'reserved').length;
  const sold = views.filter((view) => view.state === 'bought').length;
  const prices = free.map((view) => view.price);
  const from = prices.length ? Math.min(...prices) : null;

  return (
    <div class="panel-area">
      <div class="panel-head">
        <div>
          <p class="eyebrow">Area {area.code}</p>
          <h3>{area.name}</h3>
          <p class="panel-blurb">{area.blurb}</p>
        </div>
        {from !== null && (
          <div class="panel-price">
            <strong>{formatINR(from)}</strong>
            <span>{size ? SIZE_LABELS[size] : 'starting price'}</span>
          </div>
        )}
      </div>

      {views.length > 0 && (
        <div class="stat-row">
          <span class="stat stat--free">{free.length} available</span>
          <span class="stat stat--reserved">{reserved} reserved</span>
          <span class="stat stat--sold">{sold} sold out</span>
        </div>
      )}

      {views.length === 0 ? (
        <p class="panel-taken">{area.note ?? 'There are no stalls in this area.'}</p>
      ) : free.length > 0 ? (
        <div class="area-pick">
          <p class="step-note">
            {size ? 'Tap a free table to book it:' : 'Pick a table size above to book one of these:'}
          </p>
          <div class="pill-row">
            {free.slice(0, 12).map((view) => (
              <button type="button" class="pill" key={view.tableId} onClick={() => onPick(view)}>
                #{view.tableId} · {formatINR(view.price)}
              </button>
            ))}
            {free.length > 12 && <span class="pill-note">+{free.length - 12} more on the map</span>}
          </div>
        </div>
      ) : (
        <p class="panel-taken">
          Every table in this area is taken. Try another area — the auditorium wing near the stage is
          usually the last to go.
        </p>
      )}
    </div>
  );
}

function WhenWhere() {
  return (
    <div class="event-highlight" aria-label="Date, time and location">
      <div class="event-highlight-item">
        <span class="event-highlight-label">Date</span>
        <strong class="event-highlight-value">{WHEN_WHERE.date}</strong>
      </div>
      <div class="event-highlight-item">
        <span class="event-highlight-label">Time</span>
        <strong class="event-highlight-value">{WHEN_WHERE.time}</strong>
      </div>
      <div class="event-highlight-item">
        <span class="event-highlight-label">Location</span>
        <strong class="event-highlight-value">{WHEN_WHERE.place}</strong>
      </div>
    </div>
  );
}

function PaymentNotice({ numbers, numbersLabel, emails }: { numbers: string[]; numbersLabel?: string; emails: string[] }) {
  const links = numbers.length
    ? numbers.map((number) => ({ label: number, href: `https://wa.me/${number.replace(/[^\d]/g, '')}` }))
    : emails.map((email) => ({ label: email, href: `mailto:${email}` }));

  return (
    <div class="payment-notice">
      <p>
        For further details on payment, contact{' '}
        {links.map((link, index) => (
          <span key={link.label}>
            {index > 0 ? (index === links.length - 1 ? ' or ' : ', ') : ''}
            <a href={link.href} target="_blank" rel="noreferrer">
              {link.label}
            </a>
            {numbersLabel && index === 0 && <span class="contact-label"> ({numbersLabel})</span>}
          </span>
        ))}
        {links.length > 0 ? ' and we will share the payment details.' : 'us and we will share the payment details.'}
      </p>
    </div>
  );
}
