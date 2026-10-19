import { useState } from "react";
import { Badge, Box, Center, Image, Loader, SimpleGrid, Stack, Text } from "@mantine/core";
import { IconAlertCircle, IconX } from "@tabler/icons-react";
import type { HistoryItem } from "@imaginate/shared";

export const statusColor: Record<string, string> = {
  success: "green",
  error: "red",
  pending: "yellow",
  cancelled: "gray",
};

const tileStyle = {
  position: "relative",
  aspectRatio: "1 / 1",
  overflow: "hidden",
  cursor: "pointer",
  transition: "opacity 120ms ease",
} as const;

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      color={statusColor[status] ?? "gray"}
      variant="light"
      size="sm"
      style={{ position: "absolute", top: 8, left: 8, zIndex: 1 }}
    >
      {status}
    </Badge>
  );
}

function PlaceholderIcon({ status }: { status: string }) {
  if (status === "error") return <IconAlertCircle size={24} />;
  if (status === "pending") return <Loader size="sm" />;
  if (status === "cancelled") return <IconX size={24} />;
  return null;
}

function HistoryTile({
  item,
  imageIndex,
  onOpen,
}: {
  item: HistoryItem;
  imageIndex: number;
  onOpen: (item: HistoryItem) => void;
}) {
  const [hovered, setHovered] = useState(false);

  const interactive = {
    ...tileStyle,
    opacity: hovered ? 0.85 : 1,
    outline: hovered ? "2px solid var(--mantine-color-blue-4)" : "none",
    outlineOffset: -2,
  };

  if (item.outputImageCount === 0) {
    return (
      <Box
        style={interactive}
        onClick={() => onOpen(item)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        <Box
          style={{
            width: "100%",
            height: "100%",
            border: "1px dashed var(--mantine-color-default-border)",
            borderRadius: "var(--mantine-radius-md)",
          }}
        >
          <Center h="100%">
            <Stack gap={6} align="center">
              <PlaceholderIcon status={item.status} />
              <Text size="xs" c="dimmed">
                {item.status}
              </Text>
            </Stack>
          </Center>
        </Box>
        {item.status !== "success" && <StatusBadge status={item.status} />}
      </Box>
    );
  }

  return (
    <Box
      style={interactive}
      onClick={() => onOpen(item)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <Image
        src={`/api/history/${item.id}/images/${imageIndex}`}
        alt={item.prompt.slice(0, 120)}
        radius="md"
        loading="lazy"
        w="100%"
        h="100%"
        fit="cover"
      />
      {item.status !== "success" && <StatusBadge status={item.status} />}
    </Box>
  );
}

export function HistoryGrid({
  items,
  onOpen,
}: {
  items: HistoryItem[];
  onOpen: (item: HistoryItem) => void;
}) {
  const tiles = items.flatMap((item) =>
    Array.from({ length: Math.max(item.outputImageCount, 1) }, (_, imageIndex) => ({
      item,
      imageIndex,
    })),
  );

  return (
    <SimpleGrid cols={{ base: 2, xs: 3, sm: 4, md: 5, lg: 6 }} spacing="sm">
      {tiles.map(({ item, imageIndex }) => (
        <HistoryTile
          key={`${item.id}-${imageIndex}`}
          item={item}
          imageIndex={imageIndex}
          onOpen={onOpen}
        />
      ))}
    </SimpleGrid>
  );
}
