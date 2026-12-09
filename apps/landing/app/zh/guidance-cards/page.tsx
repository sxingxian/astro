import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("zh", "guide");

export default function Page() {
  return <ServicePage service="guide" lang="zh" />;
}
