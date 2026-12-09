import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("en", "guide");

export default function Page() {
  return <ServicePage service="guide" lang="en" />;
}
