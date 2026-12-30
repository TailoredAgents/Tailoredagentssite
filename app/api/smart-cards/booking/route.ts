import { publicRequestKey } from '@/lib/operations/public-inquiries';
import { cardError, cardRateLimit, json, readCardRequest } from '@/lib/smart-cards/http';
import { bookingStatus, nextDiscovery, reserveSales, salesAvailability } from '@/lib/booking/sales';
import { publicRequest } from '@/lib/booking/sales-contract';

export async function POST(request: Request) {
  try {
    const parsed = publicRequest.safeParse(await readCardRequest(request, 3500));
    if (!parsed.success) return json({ message: 'Please check the time, name, phone and consent.' }, 400);
    const v = parsed.data;
    await cardRateLimit(
      'sales-public:' + v.operation,
      publicRequestKey(request.headers),
      v.operation === 'book' ? 6 : 60,
      600,
    );
    if (v.operation === 'status') return json(await bookingStatus(v.idempotencyKey));
    if (v.operation === 'slots' && !v.day) return json(await nextDiscovery(v.timezone));
    if (v.operation === 'slots')
      return json(await salesAvailability({ host: v.host, day: v.day, timezone: v.timezone }));
    const { operation: _operation, ...input } = v;
    return json(await reserveSales(input));
  } catch (e) {
    return cardError(e);
  }
}
