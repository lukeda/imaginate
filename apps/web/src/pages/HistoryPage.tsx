import { useEffect, useState } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Center,
  Code,
  Drawer,
  Flex,
  Group,
  Image,
  Loader,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
  Transition,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useNavigate } from "react-router-dom";
import {
  IconAlertCircle,
  IconLayoutGrid,
  IconList,
  IconPhotoPlus,
  IconRefresh,
  IconX,
} from "@tabler/icons-react";
import type { GeneratedImage, HistoryDetail, HistoryItem } from "@imaginate/shared";
import { api } from "../api";
import { HistoryGrid, statusColor } from "../components/HistoryGrid";
import { ImageLightbox } from "../components/ImageLightbox";
import { formatCost } from "../cost";
import { extensionFor } from "../imageUtils";
import { setPendingReuse } from "../reuse";

type HistoryView = "list" | "grid";

const VIEW_STORAGE_KEY = "imaginate-history-view";

function initialView(): HistoryView {
  try {
    return localStorage.getItem(VIEW_STORAGE_KEY) === "grid" ? "grid" : "list";
  } catch {
    return "list";
  }
}

export function HistoryPage() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<HistoryDetail | null>(null);
  const [open, setOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [view, setView] = useState<HistoryView>(initialView);
  const isWide = useMediaQuery("(min-width: 1420px)");
  const isMobile = useMediaQuery("(max-width: 767px)");
  const navigate = useNavigate();

  function changeView(value: string) {
    const next: HistoryView = value === "grid" ? "grid" : "list";
    setView(next);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Storage may be unavailable (private mode, quota); fall back to in-memory only.
    }
  }

  // Open the shared detail panel/drawer for a generation, used by both list and grid views.
  function openDetail(id: number) {
    setOpen(true);
    setDetail(null);
    setLightboxIndex(null);
    api
      .historyDetail(id)
      .then(setDetail)
      .catch((err: Error) => {
        setError(err.message);
        setOpen(false);
      });
  }

  // Stash the entry for the Generate page, then go there. With an image, that output image
  // is attached as the reference image; without, only prompt and model are restored.
  function handleReuse(entry: HistoryDetail, image: GeneratedImage | null, imageIndex?: number) {
    setPendingReuse({
      model: entry.model,
      prompt: entry.prompt,
      images: image
        ? [
            {
              name: `history-${entry.id}-${(imageIndex ?? 0) + 1}.${extensionFor(image)}`,
              dataUrl: image.dataUrl,
            },
          ]
        : [],
    });
    navigate("/");
  }

  useEffect(() => {
    api
      .history()
      .then((res) => setItems(res.items))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const detailContent = !detail ? (
    <Center mih={200}>
      <Loader />
    </Center>
  ) : (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Text fw={500}>{detail.model}</Text>
        <Group gap={6}>
          {detail.cost !== null && detail.cost !== undefined && (
            <Badge color="teal" variant="light">
              {formatCost(detail.cost)}
            </Badge>
          )}
          <Badge color={statusColor[detail.status] ?? "gray"} variant="light">
            {detail.status}
          </Badge>
          {isWide && (
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label="Close details"
              onClick={() => setOpen(false)}
            >
              <IconX size={16} />
            </ActionIcon>
          )}
        </Group>
      </Group>
      {detail.images.length > 0 && (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          {detail.images.map((image, index) => (
            <Stack key={index} gap="xs">
              <Image
                src={image.dataUrl}
                alt={`Result ${index + 1}`}
                radius="md"
                style={{ cursor: "zoom-in" }}
                onClick={() => setLightboxIndex(index)}
              />
              <Button
                size="xs"
                variant="light"
                leftSection={<IconPhotoPlus size={14} />}
                onClick={() => handleReuse(detail, image, index)}
              >
                Reuse with image
              </Button>
            </Stack>
          ))}
        </SimpleGrid>
      )}
      <Text size="sm">{detail.prompt}</Text>
      {detail.error && (
        <Alert color="red" icon={<IconAlertCircle size={18} />}>
          {detail.error}
        </Alert>
      )}
      {detail.text && <Text size="sm">{detail.text}</Text>}
      <Button
        variant="light"
        leftSection={<IconRefresh size={16} />}
        onClick={() => handleReuse(detail, null)}
      >
        Reuse
      </Button>
      <Code block>
        {JSON.stringify(
          {
            id: detail.id,
            model: detail.model,
            status: detail.status,
            prompt: detail.prompt,
            text: detail.text,
            error: detail.error,
            cost: detail.cost,
            durationMs: detail.durationMs,
            inputImageCount: detail.inputImageCount,
            outputImageCount: detail.outputImageCount,
            completionTokens: detail.completionTokens,
            createdAt: detail.createdAt,
            imageCount: detail.images.length,
          },
          null,
          2,
        )}
      </Code>
    </Stack>
  );

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-start">
        <div>
          <Title order={2}>History</Title>
          <Text c="dimmed" size="sm">
            Every request made from this device, stored in a local SQLite file.
          </Text>
        </div>
        <SegmentedControl
          value={view}
          onChange={changeView}
          size="sm"
          aria-label="History view"
          data={[
            { value: "list", label: <IconList size={16} aria-label="List view" /> },
            { value: "grid", label: <IconLayoutGrid size={16} aria-label="Grid view" /> },
          ]}
        />
      </Group>

      {error && (
        <Alert color="red" icon={<IconAlertCircle size={18} />}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Center mih={200}>
          <Loader />
        </Center>
      ) : items.length === 0 ? (
        <Text c="dimmed" size="sm">
          No generations yet.
        </Text>
      ) : (
        <Flex gap="md" align="flex-start" wrap="nowrap">
          <Box style={{ flex: "1 1 640px", minWidth: 0 }}>
            {view === "list" ? (
              <Card withBorder radius="md" padding={0}>
                <Table.ScrollContainer minWidth={640}>
                  <Table highlightOnHover striped>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>When</Table.Th>
                        <Table.Th w={48}>Img</Table.Th>
                        <Table.Th>Model</Table.Th>
                        <Table.Th>Prompt</Table.Th>
                        <Table.Th>Status</Table.Th>
                        <Table.Th>Time</Table.Th>
                        <Table.Th>Cost</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {items.map((item) => (
                        <Table.Tr
                          key={item.id}
                          style={{ cursor: "pointer" }}
                          onClick={() => openDetail(item.id)}
                        >
                          <Table.Td>{new Date(item.createdAt).toLocaleString()}</Table.Td>
                          <Table.Td>
                            {item.outputImageCount > 0 ? (
                              <Image
                                src={`/api/history/${item.id}/images/0`}
                                alt=""
                                w={32}
                                h={32}
                                fit="cover"
                                radius="sm"
                                loading="lazy"
                              />
                            ) : (
                              <Text c="dimmed" size="sm">
                                —
                              </Text>
                            )}
                          </Table.Td>
                          <Table.Td>{item.model}</Table.Td>
                          <Table.Td style={{ maxWidth: 320 }}>
                            <Text size="sm" lineClamp={1}>
                              {item.prompt}
                            </Text>
                          </Table.Td>
                          <Table.Td>
                            <Badge color={statusColor[item.status] ?? "gray"} variant="light">
                              {item.status}
                            </Badge>
                          </Table.Td>
                          <Table.Td>
                            {item.durationMs === null
                              ? "—"
                              : `${(item.durationMs / 1000).toFixed(1)}s`}
                          </Table.Td>
                          <Table.Td>{formatCost(item.cost ?? null) ?? "—"}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Card>
            ) : (
              <HistoryGrid items={items} onOpen={(item) => openDetail(item.id)} />
            )}
          </Box>
          {isWide ? (
            <Transition mounted={open} transition="slide-left">
              {(transitionStyle) => (
                <Box
                  style={{
                    ...transitionStyle,
                  flex: "1 1 300px",
                  minWidth: 300,
                  maxWidth: 480,
                    position: "sticky",
                    top: 76,
                    maxHeight: "calc(100vh - 92px)",
                    overflowY: "auto",
                  }}
                >
                  <Paper withBorder radius="md" p="md">
                    {detailContent}
                  </Paper>
                </Box>
              )}
            </Transition>
          ) : (
            <Drawer
              opened={open}
              onClose={() => setOpen(false)}
              position="right"
              size={isMobile ? "100%" : "md"}
              title="Generation detail"
            >
              {detailContent}
            </Drawer>
          )}
        </Flex>
      )}

      {detail && lightboxIndex !== null && (
        <ImageLightbox
          images={detail.images}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onNavigate={setLightboxIndex}
        />
      )}
    </Stack>
  );
}
