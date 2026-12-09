import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("en", "tarot");

export default function Page() {
  return <ServicePage service="tarot" lang="en" />;
}
