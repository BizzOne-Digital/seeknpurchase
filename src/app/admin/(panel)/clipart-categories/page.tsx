import { ResourceManager } from "@/components/admin/ResourceManager";

export const metadata = { title: "Clip Art Categories" };

export default function Page() {
  return <ResourceManager resource="clipartCategories" description="Create, rename and archive clip art categories. Turning a category off hides its clip art from customers without deleting anything." />;
}
