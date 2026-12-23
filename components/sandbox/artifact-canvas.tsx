import { useCanvas, type CreateScene } from "@/components/sandbox/use-canvas";

/**
 * A scene filling the stage. Vertical swipes still scroll the page; the rest go to the scene.
 *
 * @param label - What the artifact shows, for screen readers.
 */
export function ArtifactCanvas({
  scene,
  label,
}: {
  scene: CreateScene;
  label: string;
}) {
  const canvasRef = useCanvas(scene);
  return (
    // the heading font, for scenes that set type: they read it off the canvas
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      // a drag that runs off the stage doesn't select the text around it
      onMouseDown={(event) => event.preventDefault()}
      className="font-heading block size-full touch-pan-y"
    />
  );
}
