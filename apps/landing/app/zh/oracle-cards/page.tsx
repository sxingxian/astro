import { ServicePage } from "@/components/ServicePage";
import { metadataFor } from "@/content/meta";

export const metadata = metadataFor("zh", "oracle");

export default function Page() {
  return <ServicePage service="oracle" lang="zh" />;
}
