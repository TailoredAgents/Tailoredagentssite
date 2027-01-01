"use client";
import { useState, useRef, useEffect } from "react";
import { getOutreachTimes, bookOutreachAction } from "@/lib/outreach/booking-actions";
import { businessDateKey, formatEasternTime } from "@/lib/time";
import {isPartnerOutcome} from "@/lib/outreach/outcomes";
import type { PublicSlot } from "@/lib/booking/calendar";
import type { Workspace } from "@/lib/outreach/workspace";

type Entry = NonNullable<Workspace["selected"]>;
export type WrapUp = { callId?: string; answeredBy?: string; internal?: boolean; outcome: string; note: string; phone: string; revision: string };
export function Booking({
  entry,
  wrap,
  previous,
  onClose,
  onBooked,
}: {
  entry: Entry;
  wrap?: WrapUp;
  previous?:NonNullable<Workspace["report"]>["appointment"];
  onClose: () => void;
  onBooked: () => void;
}) {
  const d = entry.details;
  const [kind, setKind] = useState(previous?.location==="By phone"?"call":"visit"),
    [profile, setProfile] = useState(previous?.profile==="austin"?"austin":"jeffrey"),
    [day, setDay] = useState("");
  const [slots, setSlots] = useState<PublicSlot[]>([]),
    [slot, setSlot] = useState(""),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(""),
    [reload, setReload] = useState(0);
  const request = useRef("");
  useEffect(() => {
    if (!request.current) request.current = crypto.randomUUID();
    let current = true;
    setLoading(true);
    setSlot("");
    setSlots([]);
    getOutreachTimes(profile, day)
      .then((items) => {
        if (current) {
          setSlots(items);

        }
      })
      .catch(() => {
        if (current) setNotice("Could not load calendar times. Refresh times to try again.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [profile, day, reload]);
  return (
    <section className="out-follow">
      <h3>{previous?"Reschedule appointment":isPartnerOutcome(wrap?.outcome)?"Book referral meeting":"Book appointment"}</h3>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !slot) return;
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setNotice("");
          try {
            const result = await bookOutreachAction({
              ...Object.fromEntries(f),
              kind,
              profile,
              slot,
              member: entry.id,
              revision: entry.revision,
              startsAt:slots.find(s=>s.id===slot)?.startsAt,
              endsAt:slots.find(s=>s.id===slot)?.endsAt,
              previous:previous?{id:previous.id,version:previous.version}:undefined,
              request: request.current,
              wrap,
            });
            if (result.error) {
              setNotice(result.error);
              setReload((n) => n + 1);
            } else onBooked();
          } catch {
            setNotice("Booking could not be confirmed. Retry with the same details.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="out-fields">
          {!wrap&&!previous&&<label className="out-test"><input type="checkbox" name="partnerMeeting"
            defaultChecked={entry.outcome==="Partner interested"||entry.outcome==="Partner next step agreed"}/>Referral partner meeting</label>}
          <label>
            Salesperson
            <select value={profile} onChange={(e) => setProfile(e.target.value)}>
              <option value="austin">Austin</option>
              <option value="jeffrey">Jeffrey</option>
            </select>
          </label>
          <label>
            Appointment type
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="visit">On-site visit</option>
              <option value="call">Phone appointment</option>
            </select>
          </label>
          <label>
            Date (Eastern)
            <input type="date" value={day} min={businessDateKey()} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label>
            Available time (Eastern)
            <select required disabled={loading || !slots.length} value={slot} onChange={(e) => setSlot(e.target.value)}>
              <option value="">{loading ? "Loading times…" : slots.length?"Choose the agreed time":"No openings"}</option>
              {slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatEasternTime(s.startsAt)} ·{" "}
                  {Math.round((Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 60000)} min
                </option>
              ))}
            </select>
          </label>
          <label>
            Meeting contact
            <input name="person" maxLength={300} defaultValue={previous?.contact||d.ownerName || d.contactName} />
          </label>
          <label>
            Contact phone
            <input
              name="phone"
              type="tel"
              maxLength={50}
              required={kind === "call"}
              defaultValue={[wrap?.phone, previous?.phone??undefined, d.ownerPhone, d.phone, d.alternatePhone].find(
                (n) => n && !entry.wrong.includes(n),
              )}
            />
          </label>
          <label hidden={kind !== "visit"}>
            Meeting address
            <input name="address" required={kind === "visit"} maxLength={200} defaultValue={previous?.location && previous.location!=="By phone"?previous.location:d.address} />
          </label>
          <label>
            Handoff note
            <textarea name="note" defaultValue={previous?.note||""} maxLength={2000} placeholder="What should the salesperson know before the meeting?" />
          </label>
        </fieldset>
        {!loading&&!slots.length&&profile==="austin"&&<p>Austin has no verified openings. Try Jeffrey or another date.</p>}
        <p className="out-hint">Confirm the agreed time. {previous?"The original stays booked until the move succeeds.":""} Send a confirmation separately from Text or Email.</p>
        <div className="out-actions">
          <button className="out-primary" disabled={busy || loading || !slot}>
            {previous?"Confirm new time":wrap ? "Book & next" : "Confirm appointment"}
          </button>
          <button type="button" disabled={busy || loading} onClick={() => setReload((n) => n + 1)}>
            Refresh times
          </button>
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
      <p role="status">{notice}</p>
    </section>
  );
}
