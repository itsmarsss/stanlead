// The media kit block on the Path Card (D45): who A is as a creator, from the run, never
// written by a model. Renders nothing when the card has no `creator`. Only present fields show.
import type { CardCreator } from "@/lib/types";

const pill = "inline-flex items-center rounded-full border border-[#E6E6EB] bg-white py-0.5 font-medium transition-colors hover:border-[#7C5CF0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C5CF0]";

export function MediaKit({ creator, hideBookingUrl }: { creator?: CardCreator; hideBookingUrl?: string }) {
  if (!creator) return null;
  const { name, handle, platforms, storeUrl, bookingUrl, offers, audience, proof } = creator;
  const booking = bookingUrl && bookingUrl !== hideBookingUrl ? bookingUrl : undefined;
  return (
    <section aria-labelledby="media-kit-title" data-media-kit
      className="flex flex-col gap-4 rounded-[16px] border border-[#E6E6EB] bg-white p-5 text-[#1A1A2E] shadow-[0_1px_2px_rgba(26,26,46,0.04),0_8px_24px_rgba(26,26,46,0.06)] sm:p-6">
      <header className="flex flex-col gap-1">
        <h2 id="media-kit-title" className="text-[18px] font-semibold leading-tight">
          {name}
          {handle && <span className="ml-2 text-[15px] font-normal text-muted">{handle}</span>}
        </h2>
        {platforms && platforms.length > 0 && (
          <ul aria-label="Platforms" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
            {platforms.map((p, i) => (
              <li key={p} className="flex items-center gap-3">
                {i > 0 && <span aria-hidden className="h-3 w-px bg-[#E6E6EB]" />}
                {p}
              </li>
            ))}
          </ul>
        )}
      </header>

      {audience && <p className="text-[15px] leading-snug"><span className="text-muted">For </span>{audience}</p>}

      {offers && offers.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-[14px] font-medium text-muted">Offers</h3>
          <ul className="flex flex-col divide-y divide-[#E6E6EB] rounded-[12px] border border-[#E6E6EB]">
            {offers.map((o, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                <span className="flex min-w-0 flex-col">
                  <span className="text-[15px] font-medium leading-snug">{o.title}</span>
                  <span className="text-[12px] text-muted">{o.kind.charAt(0).toUpperCase() + o.kind.slice(1)}</span>
                </span>
                {o.price && <span className="shrink-0 text-[15px] font-semibold tabular-nums">{o.price}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {(storeUrl || booking) && (
        <div className="flex flex-wrap gap-2">
          {storeUrl && (
            <a href={storeUrl} target="_blank" rel="noopener noreferrer"
              className={`${pill} min-h-9 px-4 text-[14px] text-[#7C5CF0]`}>
              Visit store
            </a>
          )}
          {booking && <a href={booking} target="_blank" rel="noopener noreferrer" className={`${pill} min-h-9 px-4 text-[14px] text-[#1A1A2E]`}>Booking page</a>}
        </div>
      )}

      {proof.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-[14px] font-medium text-muted">Proof</h3>
          <ul className="flex flex-wrap gap-1.5">
            {proof.map(p => (
              <li key={p.url + p.label}>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className={`${pill} min-h-8 px-3 text-[13px] text-[#1A1A2E]`}>{p.label}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
