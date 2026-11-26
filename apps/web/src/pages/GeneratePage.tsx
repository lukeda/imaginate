import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Center,
  Divider,
  Grid,
  Group,
  Image,
  Loader,
  MultiSelect,
  NumberInput,
  Overlay,
  Paper,
  Progress,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  Title,
  Tooltip,
} from "@mantine/core";
import { useDebouncedCallback } from "@mantine/hooks";
import type { OptionsFilter } from "@mantine/core";
import { Dropzone, IMAGE_MIME_TYPE, type FileWithPath } from "@mantine/dropzone";
import { notifications } from "@mantine/notifications";
import { IconAlertCircle, IconDownload, IconPhotoPlus, IconPlayerStop, IconX } from "@tabler/icons-react";
import type {
  GenerateRequest,
  GenerateResponse,
  GeneratedImage,
  ImageModel,
  InputImage,
  ProviderRouting,
} from "@imaginate/shared";
import { api } from "../api";
import {
  estimatePerImageCost,
  formatCost,
  pricingLineLabel,
  resolutionToMegapixels,
} from "../cost";
import { extensionFor } from "../imageUtils";
import { takePendingReuse } from "../reuse";
import { PromptTextarea } from "../components/PromptTextarea";

const DEFAULT_MAX_IMAGES = 8;
const DEFAULT_TOKENS_PER_IMAGE = 2000;

// MIME types used when dragging a generated image into the reference images area.
const REF_IMAGE_MIME = "application/x-imaginate-image";
const REF_IMAGE_NAME_MIME = "application/x-imaginate-image-name";

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

const SORT_OPTIONS = [
  { value: "price", label: "Price" },
  { value: "throughput", label: "Throughput" },
  { value: "latency", label: "Latency" },
];

export function GeneratePage() {
  const [models, setModels] = useState<ImageModel[]>([]);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);

  const promptRef = useRef("");
  const [prompt, setPrompt] = useState("");
  const [restoredPrompt, setRestoredPrompt] = useState("");
  const [promptNonce, setPromptNonce] = useState(0);
  const [pendingReuse] = useState(() => takePendingReuse());
  const [images, setImages] = useState<InputImage[]>([]);
  const [dropHighlight, setDropHighlight] = useState(false);
  const dragDepth = useRef(0);

  const [aspectRatio, setAspectRatio] = useState<string | null>(null);
  const [resolution, setResolution] = useState<string | null>(null);
  const [quality, setQuality] = useState<string | null>(null);
  const [outputFormat, setOutputFormat] = useState<string | null>(null);
  const [background, setBackground] = useState<string | null>(null);
  const [count, setCount] = useState<number | string>(1);
  const [seed, setSeed] = useState<number | string>("");
  const [streamPref, setStreamPref] = useState(true);

  const [providerMode, setProviderMode] = useState<string>("none");
  const [providerList, setProviderList] = useState<string[]>([]);
  const [providerSort, setProviderSort] = useState<string | null>(null);
  const [allowFallbacks, setAllowFallbacks] = useState(true);
  const [providerOptions, setProviderOptions] = useState("");

  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [preview, setPreview] = useState<GeneratedImage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [tokenBasis, setTokenBasis] = useState<number | string>(DEFAULT_TOKENS_PER_IMAGE);
  const tokenBasisEdited = useRef(false);

  useEffect(() => {
    api
      .models()
      .then((res) => {
        setModels(res.models);
        setModel((current) => current ?? res.models[0]?.id ?? null);
        applyReuseToModel(res.models);
      })
      .catch((err: Error) => setModelsError(err.message))
      .finally(() => setModelsLoading(false));
  }, []);

  // Apply the model/reference-image part of a History-page reuse once the model list is
  // available to validate against. The prompt part is restored immediately on mount.
  function applyReuseToModel(loadedModels: ImageModel[]) {
    if (!pendingReuse) return;
    const { model: reuseModel, images: reuseImages } = pendingReuse;
    let target: ImageModel | null = null;
    if (reuseModel) {
      target = loadedModels.find((m) => m.id === reuseModel) ?? null;
      if (target) {
        setModel(target.id);
      } else {
        notifications.show({
          color: "yellow",
          message: `Model ${reuseModel} is no longer available; keeping the current selection.`,
        });
      }
    }
    if (reuseImages.length === 0 || !target) return;
    if (!target.supportsImageInput) {
      notifications.show({
        color: "yellow",
        message: "The selected model does not accept image input; reference images were not restored.",
      });
      return;
    }
    const cap = target.maxInputImages ?? DEFAULT_MAX_IMAGES;
    const trimmed = reuseImages.slice(0, cap);
    setImages(trimmed);
    if (trimmed.length < reuseImages.length) {
      notifications.show({
        color: "yellow",
        message: `Restored ${trimmed.length} of ${reuseImages.length} reference images (model limit).`,
      });
    }
  }

  useEffect(() => {
    if (!loading) return;
    setElapsed(0);
    const started = Date.now();
    const timer = window.setInterval(() => setElapsed(Date.now() - started), 100);
    return () => window.clearInterval(timer);
  }, [loading]);

  const syncPromptState = useDebouncedCallback((value: string) => setPrompt(value), 120);
  const handlePromptChange = useCallback(
    (value: string) => {
      promptRef.current = value;
      syncPromptState(value);
    },
    [syncPromptState],
  );

  // Restore the prompt stashed by the History page ("Reuse") right away, before models load.
  // The uncontrolled textarea picks it up via a remount with a new defaultValue.
  useEffect(() => {
    if (!pendingReuse?.prompt) return;
    promptRef.current = pendingReuse.prompt;
    setPrompt(pendingReuse.prompt);
    setRestoredPrompt(pendingReuse.prompt);
    setPromptNonce((n) => n + 1);
  }, [pendingReuse]);

  const selected = useMemo(() => models.find((m) => m.id === model) ?? null, [models, model]);
  const maxImages = selected?.maxInputImages ?? DEFAULT_MAX_IMAGES;
  const canAttach = selected?.supportsImageInput ?? false;

  const basis = useMemo(
    () => ({
      tokensPerImage:
        Number.isFinite(Number(tokenBasis)) && Number(tokenBasis) > 0
          ? Number(tokenBasis)
          : DEFAULT_TOKENS_PER_IMAGE,
      megapixels: resolutionToMegapixels(resolution),
    }),
    [tokenBasis, resolution],
  );

  const hasRatePricing = useMemo(
    () =>
      selected?.providers.some((p) =>
        p.pricing.some((l) => l.unit === "token" || l.unit === "megapixel"),
      ) ?? false,
    [selected],
  );

  const cheapestPrice = useMemo(() => {
    if (!selected?.providers.length) return null;
    const costs = selected.providers
      .map((p) => estimatePerImageCost(p.pricing, basis))
      .filter((c): c is number => c !== null);
    return costs.length > 0 ? Math.min(...costs) : null;
  }, [selected, basis]);

  const providerCosts = useMemo(() => {
    if (!selected) return null;
    const costs = new Map<string, number | null>();
    for (const provider of selected.providers) {
      costs.set(provider.slug, estimatePerImageCost(provider.pricing, basis));
    }
    return costs;
  }, [selected, basis]);

  const prevModel = useRef<string | null>(null);
  useEffect(() => {
    if (prevModel.current === model) return;
    prevModel.current = model;
    setAspectRatio(null);
    setResolution(null);
    setQuality(null);
    setOutputFormat(null);
    setBackground(null);
    setCount(1);
    setProviderList([]);
    tokenBasisEdited.current = false;
  }, [model, models]);

  useEffect(() => {
    if (!selected) return;
    const basisDefault = selected.avgOutputTokens ?? DEFAULT_TOKENS_PER_IMAGE;
    if (!tokenBasisEdited.current) setTokenBasis(basisDefault);
  }, [selected?.avgOutputTokens]);

  const options = useMemo(
    () => [...new Map(models.map((m) => [m.id, { value: m.id, label: m.name }])).values()],
    [models],
  );

  const modelFilter: OptionsFilter = ({ options: opts, search, limit }) => {
    const q = search.trim().toLowerCase();
    if (!q) return opts.slice(0, limit);
    const filtered = opts.filter((item) => {
      if ("items" in item) return false;
      const value = item.value.toLowerCase();
      return (
        item.label.toLowerCase().includes(q) ||
        value.includes(q) ||
        value.replace(/^fal\//, "").includes(q)
      );
    });
    return filtered.slice(0, limit);
  };

  const providerChoices = useMemo(
    () => (selected?.providers ?? []).map((p) => ({ value: p.slug, label: p.name || p.slug })),
    [selected],
  );

  const supportsStreaming = selected?.supportsStreaming ?? false;
  const streaming = supportsStreaming && streamPref && images.length === 0;
  const maxN = selected?.maxN ?? 1;

  function buildProvider(): ProviderRouting | undefined {
    if (providerMode === "none" && !providerSort && !providerOptions.trim()) return undefined;
    const routing: ProviderRouting = {};
    if (providerMode === "only" && providerList.length > 0) routing.only = providerList;
    if (providerMode === "ignore" && providerList.length > 0) routing.ignore = providerList;
    if (providerMode === "order" && providerList.length > 0) routing.order = providerList;
    if (providerSort) routing.sort = providerSort as ProviderRouting["sort"];
    if (!allowFallbacks) routing.allowFallbacks = false;
    if (providerOptions.trim()) {
      try {
        routing.options = JSON.parse(providerOptions);
      } catch {
        notifications.show({
          color: "yellow",
          message: "Provider options must be valid JSON; ignoring invalid options.",
        });
      }
    }
    return Object.keys(routing).length > 0 ? routing : undefined;
  }

  const addReferenceFiles = useCallback(
    async (files: File[]) => {
      if (!canAttach) {
        notifications.show({
          color: "yellow",
          message: "This model does not accept image input.",
        });
        return;
      }
      const room = Math.max(0, maxImages - images.length);
      if (room === 0) {
        notifications.show({
          color: "yellow",
          message: `This model accepts at most ${maxImages} image${maxImages === 1 ? "" : "s"}.`,
        });
        return;
      }
      const accepted = files.slice(0, room);
      try {
        const next = await Promise.all(
          accepted.map(async (file) => ({
            name: file.name || "pasted-image.png",
            dataUrl: await fileToDataUrl(file),
          })),
        );
        setImages((current) => [...current, ...next]);
      } catch (err) {
        notifications.show({
          color: "red",
          message: err instanceof Error ? err.message : "Could not read the image.",
        });
      }
    },
    [canAttach, maxImages, images.length],
  );

  function handleDrop(files: FileWithPath[]) {
    void addReferenceFiles(files);
  }

  // Ctrl+V anywhere on the page attaches clipboard images as reference images.
  useEffect(() => {
    function handlePaste(e: ClipboardEvent) {
      const fromItems = Array.from(e.clipboardData?.items ?? [])
        .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null);
      // Some browsers expose clipboard image files only on `files`, not as items.
      const fromFiles =
        fromItems.length > 0
          ? []
          : Array.from(e.clipboardData?.files ?? []).filter((file) =>
              file.type.startsWith("image/"),
            );
      const files = [...fromItems, ...fromFiles];
      if (files.length === 0) return;
      e.preventDefault();
      void addReferenceFiles(files);
    }
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [addReferenceFiles]);

  function addReferenceImage(dataUrl: string, name: string) {
    if (!canAttach) {
      notifications.show({
        color: "yellow",
        message: "This model does not accept image input.",
      });
      return;
    }
    if (images.length >= maxImages) {
      notifications.show({
        color: "yellow",
        message: `This model accepts at most ${maxImages} image${maxImages === 1 ? "" : "s"}.`,
      });
      return;
    }
    setImages((current) => [...current, { name, dataUrl }]);
  }

  function handleGeneratedDragStart(e: DragEvent, image: GeneratedImage, index: number) {
    const name = `generated-${result?.id ?? "preview"}-${index + 1}.${extensionFor(image)}`;
    e.dataTransfer.setData(REF_IMAGE_MIME, image.dataUrl);
    e.dataTransfer.setData(REF_IMAGE_NAME_MIME, name);
    e.dataTransfer.effectAllowed = "copy";
  }

  // Belt-and-suspenders cleanup in case the drag is cancelled without a dragleave on the target.
  function handleGeneratedDragEnd() {
    dragDepth.current = 0;
    setDropHighlight(false);
  }

  function isReferenceDrag(e: DragEvent): boolean {
    return e.dataTransfer.types.includes(REF_IMAGE_MIME);
  }

  function handleRefDragOver(e: DragEvent) {
    if (!isReferenceDrag(e)) return;
    // Always allow the drop so the notification about a full reference list can fire.
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }

  function handleRefDragEnter(e: DragEvent) {
    if (!isReferenceDrag(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDropHighlight(true);
  }

  function handleRefDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDropHighlight(false);
  }

  // Capture phase so a generated-image drop is handled before the file Dropzone reacts to it.
  function handleRefDrop(e: DragEvent) {
    const dataUrl = e.dataTransfer.getData(REF_IMAGE_MIME);
    if (!dataUrl) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDropHighlight(false);
    const name = e.dataTransfer.getData(REF_IMAGE_NAME_MIME) || `generated-${Date.now()}.png`;
    addReferenceImage(dataUrl, name);
  }

  function buildPayload(): GenerateRequest | null {
    const promptText = promptRef.current.trim();
    if (!model || !promptText) return null;
    return {
      model,
      prompt: promptText,
      images,
      aspectRatio: aspectRatio ?? undefined,
      resolution: resolution ?? undefined,
      quality: quality ?? undefined,
      outputFormat: outputFormat ?? undefined,
      background: background ?? undefined,
      n: count === "" ? undefined : Number(count),
      seed: seed === "" ? undefined : Number(seed),
      provider: buildProvider(),
    };
  }

  async function handleGenerate() {
    const payload = buildPayload();
    if (!payload) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setResult(null);
    setPreview([]);

    try {
      if (streaming) {
        for await (const event of api.generateStream(payload, controller.signal)) {
          if (event.type === "partial_image") {
            setPreview((cur) => [...cur, event.image]);
          } else if (event.type === "done") {
            setResult(event.result);
            notifications.show({
              color: "green",
              message: `Generated in ${(event.result.durationMs / 1000).toFixed(1)}s`,
            });
            api.models().then((res) => setModels(res.models)).catch(() => undefined);
          } else if (event.type === "error") {
            throw new Error(event.message);
          }
        }
      } else {
        const response = await api.generate(payload, controller.signal);
        setResult(response);
        notifications.show({
          color: "green",
          message: `Generated in ${(response.durationMs / 1000).toFixed(1)}s`,
        });
        api.models().then((res) => setModels(res.models)).catch(() => undefined);
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const providerOptionsError = useMemo(() => {
    if (!providerOptions.trim()) return undefined;
    try {
      JSON.parse(providerOptions);
      return undefined;
    } catch {
      return "Invalid JSON";
    }
  }, [providerOptions]);

  const displayImages = result?.images ?? preview;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>Generate an image</Title>
          <Text c="dimmed" size="sm">
            Runs locally against your OpenRouter and fal.ai accounts.
          </Text>
        </div>
        {selected && (
          <Group gap="xs">
            {canAttach ? (
              <Badge variant="light">Accepts up to {maxImages} images</Badge>
            ) : (
              <Badge variant="light" color="gray">
                Text input only
              </Badge>
            )}
            {streaming && (
              <Badge variant="light" color="indigo">
                Streaming
              </Badge>
            )}
            {supportsStreaming ? (
              <Switch
                size="xs"
                label="Streaming"
                checked={streamPref}
                onChange={(e) => setStreamPref(e.currentTarget.checked)}
              />
            ) : (
              <Tooltip label="This model does not support streaming">
                <Switch size="xs" label="Streaming" checked={false} disabled />
              </Tooltip>
            )}
          </Group>
        )}
      </Group>

      {modelsError && (
        <Alert color="red" icon={<IconAlertCircle size={18} />} title="Could not load models">
          {modelsError}
        </Alert>
      )}

      <Grid align="flex-start">
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card withBorder radius="md" padding="lg">
            <Stack gap="md">
              <Select
                label="Model"
                placeholder={modelsLoading ? "Loading models…" : "Search models"}
                searchable
                nothingFoundMessage="No model found"
                data={options}
                value={model}
                onChange={setModel}
                disabled={modelsLoading}
                rightSection={modelsLoading ? <Loader size="xs" /> : undefined}
                limit={100}
                filter={modelFilter}
                renderOption={({ option }) => (
                  <Stack gap={0}>
                    <Text size="sm">{option.label}</Text>
                    <Text size="xs" c="dimmed" style={{ fontFamily: "monospace" }}>
                      {option.value}
                    </Text>
                  </Stack>
                )}
              />

              {selected && selected.providers.length > 0 && (
                <Card withBorder radius="sm" padding="sm">
                  <Stack gap={6}>
                    <Group justify="space-between">
                      <Text size="xs" fw={600} c="dimmed">
                        Pricing
                      </Text>
                      {cheapestPrice !== null && (
                        <Badge color="teal" variant="light" size="xs">
                          from {formatCost(cheapestPrice)}/image est.
                        </Badge>
                      )}
                    </Group>
                    {selected.providers.map((provider) => {
                      const providerCost = providerCosts?.get(provider.slug) ?? null;
                      const isCheapest = providerCost !== null && providerCost === cheapestPrice;
                      return (
                        <Stack key={provider.slug} gap={1}>
                          <Group justify="space-between" wrap="nowrap">
                            <Group gap={6} wrap="nowrap" maw="60%">
                              <Text size="xs" truncate>
                                {provider.name}
                              </Text>
                              {provider.supportsStreaming && (
                                <Badge size="xs" variant="dot" color="indigo" tt="none">
                                  stream
                                </Badge>
                              )}
                            </Group>
                            <Text
                              size="xs"
                              fw={isCheapest ? 600 : 400}
                              c={isCheapest ? "teal" : "dimmed"}
                            >
                              {providerCost === null
                                ? "—"
                                : `${formatCost(providerCost)}/image`}
                            </Text>
                          </Group>
                          <Text
                            size="xs"
                            c="dimmed"
                            style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                          >
                            {provider.pricing.map(pricingLineLabel).join(" · ")}
                          </Text>
                        </Stack>
                      );
                    })}
                    {hasRatePricing && (
                      <Divider my={2} />
                    )}
                    {hasRatePricing && (
                      <Group justify="space-between" align="flex-end">
                        <NumberInput
                          label="Est. tokens/image"
                          min={1}
                          value={tokenBasis}
                          onChange={(value) => {
                            tokenBasisEdited.current = true;
                            setTokenBasis(value);
                          }}
                          size="xs"
                          w={150}
                        />
                        <Text size="xs" c="dimmed">
                          {resolution
                            ? `${resolution} ≈ ${resolutionToMegapixels(resolution)} MP`
                            : "est. 1 MP"}
                        </Text>
                      </Group>
                    )}
                  </Stack>
                </Card>
              )}

              <PromptTextarea
                key={promptNonce}
                promptRef={promptRef}
                onPromptChange={handlePromptChange}
                defaultValue={restoredPrompt}
              />

              <Stack gap="xs">
                <Text size="sm" fw={500}>
                  Reference images
                </Text>
                <Box
                  onDragOver={handleRefDragOver}
                  onDragEnter={handleRefDragEnter}
                  onDragLeave={handleRefDragLeave}
                  onDropCapture={handleRefDrop}
                  style={{
                    borderRadius: "var(--mantine-radius-sm)",
                    outline: dropHighlight ? "2px dashed var(--mantine-color-indigo-6)" : "none",
                    outlineOffset: 3,
                  }}
                >
                  <Dropzone
                    onDrop={handleDrop}
                    accept={IMAGE_MIME_TYPE}
                    disabled={!canAttach || images.length >= maxImages}
                    multiple
                  >
                    <Center mih={90}>
                      <Group gap="sm">
                        <IconPhotoPlus size={22} />
                        <Text size="sm" c="dimmed">
                          {canAttach
                            ? `Drop images, paste (Ctrl+V), drag a generated image in, or click to select (${images.length}/${maxImages})`
                            : "This model does not accept image input"}
                        </Text>
                      </Group>
                    </Center>
                  </Dropzone>
                </Box>

                {images.length > 0 && (
                  <SimpleGrid cols={{ base: 3, sm: 4 }} spacing="xs">
                    {images.map((image, index) => (
                      <Paper key={`${image.name}-${index}`} withBorder radius="sm" pos="relative">
                        <Image src={image.dataUrl} alt={image.name} radius="sm" h={70} fit="cover" />
                        <ActionIcon
                          size="xs"
                          color="red"
                          variant="filled"
                          pos="absolute"
                          top={4}
                          right={4}
                          onClick={() => setImages((c) => c.filter((_, i) => i !== index))}
                        >
                          <IconX size={12} />
                        </ActionIcon>
                      </Paper>
                    ))}
                  </SimpleGrid>
                )}
              </Stack>

              <Grid>
                {selected && selected.aspectRatios.length > 0 && (
                  <Grid.Col span={6}>
                    <Select
                      label="Aspect ratio"
                      placeholder="auto"
                      data={selected.aspectRatios}
                      value={aspectRatio}
                      onChange={setAspectRatio}
                      clearable
                      searchable
                    />
                  </Grid.Col>
                )}
                {selected && selected.resolutions.length > 0 && (
                  <Grid.Col span={6}>
                    <Select
                      label="Resolution"
                      placeholder="default"
                      data={selected.resolutions}
                      value={resolution}
                      onChange={setResolution}
                      clearable
                      searchable
                    />
                  </Grid.Col>
                )}
                {selected && selected.qualities.length > 0 && (
                  <Grid.Col span={6}>
                    <Select
                      label="Quality"
                      placeholder="auto"
                      data={selected.qualities}
                      value={quality}
                      onChange={setQuality}
                      clearable
                      searchable
                    />
                  </Grid.Col>
                )}
                {selected && selected.outputFormats.length > 0 && (
                  <Grid.Col span={6}>
                    <Select
                      label="Output format"
                      placeholder="default"
                      data={selected.outputFormats}
                      value={outputFormat}
                      onChange={setOutputFormat}
                      clearable
                      searchable
                    />
                  </Grid.Col>
                )}
                {selected && selected.backgrounds.length > 0 && (
                  <Grid.Col span={6}>
                    <Select
                      label="Background"
                      placeholder="auto"
                      data={selected.backgrounds}
                      value={background}
                      onChange={setBackground}
                      clearable
                      searchable
                    />
                  </Grid.Col>
                )}
                {maxN > 1 && (
                  <Grid.Col span={6}>
                    <NumberInput
                      label="Images"
                      min={1}
                      max={maxN}
                      value={count}
                      onChange={setCount}
                    />
                  </Grid.Col>
                )}
                {selected && selected.supportsSeed && (
                  <Grid.Col span={6}>
                    <NumberInput
                      label="Seed"
                      placeholder="random"
                      value={seed}
                      onChange={setSeed}
                    />
                  </Grid.Col>
                )}
              </Grid>

              <Divider />

              {selected && selected.providers.length > 0 && (
                <Stack gap="sm">
                  <Group justify="space-between">
                    <Text size="sm" fw={500}>
                      Provider routing
                    </Text>
                    <Switch
                      label="Allow fallbacks"
                      checked={allowFallbacks}
                      onChange={(e) => setAllowFallbacks(e.currentTarget.checked)}
                      size="xs"
                    />
                  </Group>
                <Select
                  label="Mode"
                  data={[
                    { value: "none", label: "No restrictions" },
                    { value: "only", label: "Use only these providers" },
                    { value: "ignore", label: "Exclude these providers" },
                    { value: "order", label: "Ordered preference" },
                  ]}
                  value={providerMode}
                  onChange={(value) => setProviderMode(value ?? "none")}
                />
                {providerMode !== "none" && (
                  <MultiSelect
                    label="Providers"
                    placeholder="Select providers…"
                    data={providerChoices}
                    value={providerList}
                    onChange={setProviderList}
                    searchable
                  />
                )}
                <Select
                  label="Route sort"
                  placeholder="Provider default"
                  data={SORT_OPTIONS}
                  value={providerSort}
                  onChange={setProviderSort}
                  clearable
                />
                <Textarea
                  label="Provider options (JSON)"
                  placeholder='{ "provider-slug": { "steps": 40 } }'
                  autosize
                  minRows={1}
                  value={providerOptions}
                  onChange={(event) => setProviderOptions(event.currentTarget.value)}
                  error={providerOptionsError}
                />
              </Stack>
              )}

              {supportsStreaming && streamPref && images.length > 0 && (
                <Text size="xs" c="dimmed">
                  Streaming unavailable with reference images — generating without streaming.
                </Text>
              )}
            </Stack>
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card withBorder radius="md" padding="lg" mih={360} pos="relative">
            {loading && displayImages.length === 0 && (
              <Overlay blur={2} backgroundOpacity={0.35} zIndex={1}>
                <Center h="100%">
                  <Stack align="center" gap="xs">
                    <Loader />
                    <Text size="sm">Generating…</Text>
                  </Stack>
                </Center>
              </Overlay>
            )}

            {error && (
              <Alert color="red" icon={<IconAlertCircle size={18} />} title="Generation failed">
                {error}
              </Alert>
            )}

            {!error && displayImages.length === 0 && !loading && (
              <Center mih={320}>
                <Text c="dimmed" size="sm">
                  Your generated image will appear here.
                </Text>
              </Center>
            )}

            {displayImages.length > 0 && (
              <Stack gap="md">
                <Group justify="space-between">
                  <Text fw={500}>{result?.model ?? model}</Text>
                  <Group gap={6}>
                    {loading && displayImages.length > 0 && (
                      <Badge variant="light" color="indigo">
                        {preview.length} / {count}
                      </Badge>
                    )}
                    {result?.cost !== null && result?.cost !== undefined && (
                      <Badge variant="light" color="teal">
                        {formatCost(result.cost)}
                      </Badge>
                    )}
                    {result && <Badge variant="light">{(result.durationMs / 1000).toFixed(1)}s</Badge>}
                  </Group>
                </Group>
                <SimpleGrid cols={{ base: 1, sm: displayImages.length > 1 ? 2 : 1 }} spacing="md">
                  {displayImages.map((image, index) => (
                    <Stack key={index} gap="xs">
                      <Box
                        draggable
                        onDragStart={(e) => handleGeneratedDragStart(e, image, index)}
                        onDragEnd={handleGeneratedDragEnd}
                        style={{ cursor: "grab" }}
                      >
                        <Image
                          src={image.dataUrl}
                          alt={`Generated ${index + 1}`}
                          radius="md"
                          style={{ opacity: loading && result === null ? 0.7 : 1 }}
                        />
                      </Box>
                      {result && (
                        <Group gap={6}>
                          <Button
                            component="a"
                            href={image.dataUrl}
                            download={`generation-${result.id}-${index + 1}.${extensionFor(image)}`}
                            variant="light"
                            leftSection={<IconDownload size={16} />}
                            size="xs"
                          >
                            Download
                          </Button>
                          <Button
                            variant="light"
                            leftSection={<IconPhotoPlus size={16} />}
                            size="xs"
                            onClick={() =>
                              addReferenceImage(
                                image.dataUrl,
                                `generated-${result.id}-${index + 1}.${extensionFor(image)}`,
                              )
                            }
                          >
                            Use as reference
                          </Button>
                        </Group>
                      )}
                    </Stack>
                  ))}
                </SimpleGrid>
                {result?.text && (
                  <Text size="sm" c="dimmed">
                    {result.text}
                  </Text>
                )}
              </Stack>
            )}
          </Card>
        </Grid.Col>
      </Grid>

      <Box
        pos="sticky"
        bottom={0}
        bg="var(--mantine-color-body)"
        py="md"
        mx={{
          base: "calc((var(--app-shell-padding) + var(--mantine-spacing-xs)) * -1)",
          sm: "calc((var(--app-shell-padding) + var(--mantine-spacing-md)) * -1)",
        }}
        px={{
          base: "calc(var(--app-shell-padding) + var(--mantine-spacing-xs))",
          sm: "calc(var(--app-shell-padding) + var(--mantine-spacing-md))",
        }}
        style={{
          zIndex: 100,
          marginBottom: "calc((var(--app-shell-padding) + var(--mantine-spacing-md)) * -1)",
          borderTop: "1px solid var(--mantine-color-default-border)",
        }}
      >
        <Group align="center" gap="md">
          <Button
            onClick={handleGenerate}
            loading={loading}
            disabled={loading || !model || !prompt.trim()}
            size="md"
            style={{ flex: 1, maxWidth: 480 }}
          >
            Generate{streaming ? " (streaming)" : ""}
          </Button>

          {loading && (
            <Stack gap={4} style={{ flex: 1 }}>
              <Progress value={100} animated striped />
              <Group justify="space-between">
                <Text size="xs" c="dimmed">
                  Generating… {(elapsed / 1000).toFixed(1)}s
                </Text>
                <Button
                  size="xs"
                  color="red"
                  variant="light"
                  leftSection={<IconPlayerStop size={14} />}
                  onClick={() => abortRef.current?.abort()}
                >
                  Stop
                </Button>
              </Group>
            </Stack>
          )}
        </Group>
      </Box>
    </Stack>
  );
}