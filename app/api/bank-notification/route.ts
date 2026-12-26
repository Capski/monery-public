import { checkBankNotification } from "@/lib/ingest";
import { handlePost } from "@/lib/respond";

export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return handlePost(request, checkBankNotification);
}
