import { useEffect } from "react";
import { ActionIcon, Box, Modal, Text } from "@mantine/core";
import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import type { GeneratedImage } from "@imaginate/shared";

type ImageLightboxProps = {
  images: GeneratedImage[];
  /** Index of the image to show; the component mounts only while open. */
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
};

// Fullscreen viewer for generation results: dark backdrop, arrow/keyboard
// navigation between images, Escape or backdrop click to close.
export function ImageLightbox({ images, index, onClose, onNavigate }: ImageLightboxProps) {
  const count = images.length;
  const current = Math.min(Math.max(index, 0), Math.max(count - 1, 0));
  const multiple = count > 1;

  function step(delta: number) {
    if (count === 0) return;
    onNavigate(Math.min(Math.max(current + delta, 0), count - 1));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft") step(-1);
      else if (event.key === "ArrowRight") step(1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen
      withCloseButton={false}
      overlayProps={{ opacity: 1, color: "var(--mantine-color-body)" }}
      styles={{
        content: { background: "var(--mantine-color-body)" },
        body: { height: "100%", padding: 0 },
      }}
    >
      <Box
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
        onClick={(event) => {
          // Close when clicking the empty dark area around the image,
          // but not when clicking the image or a control.
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <img
          src={images[current]?.dataUrl}
          alt={`Result ${current + 1} of ${count}`}
          style={{
            margin: 48,
            maxWidth: "calc(100% - 96px)",
            maxHeight: "calc(100% - 96px)",
            objectFit: "contain",
            borderRadius: 8,
          }}
        />
        {multiple && (
          <ActionIcon
            variant="subtle"
            c="white"
            size="xl"
            aria-label="Previous image"
            disabled={current === 0}
            onClick={() => step(-1)}
            style={{
              position: "absolute",
              left: 12,
              top: "50%",
              transform: "translateY(-50%)",
              background: "rgba(0, 0, 0, 0.55)",
            }}
          >
            <IconChevronLeft size={32} />
          </ActionIcon>
        )}
        {multiple && (
          <ActionIcon
            variant="subtle"
            c="white"
            size="xl"
            aria-label="Next image"
            disabled={current === count - 1}
            onClick={() => step(1)}
            style={{
              position: "absolute",
              right: 12,
              top: "50%",
              transform: "translateY(-50%)",
              background: "rgba(0, 0, 0, 0.55)",
            }}
          >
            <IconChevronRight size={32} />
          </ActionIcon>
        )}
        {multiple && (
          <Text size="sm" style={{ position: "absolute", top: 18, left: 20 }}>
            {current + 1} / {count}
          </Text>
        )}
        <ActionIcon
          variant="subtle"
          c="white"
          size="lg"
          aria-label="Close viewer"
          onClick={onClose}
          style={{ position: "absolute", top: 16, right: 16, background: "rgba(0, 0, 0, 0.55)" }}
        >
          <IconX size={22} />
        </ActionIcon>
      </Box>
    </Modal>
  );
}
