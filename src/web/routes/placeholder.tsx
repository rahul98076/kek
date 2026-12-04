import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface PlaceholderPageProps {
  title: string;
}

export const PlaceholderPage = ({ title }: PlaceholderPageProps) => (
  <div className="space-y-4">
    <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Coming in a later phase.</CardDescription>
      </CardHeader>
    </Card>
  </div>
);
