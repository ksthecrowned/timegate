/**
 * Preuve de présence : fermer les yeux puis les rouvrir. Arrête une photo, imprimée ou sur écran.
 * N'arrête PAS une vidéo de la personne qui cligne des yeux.
 * Seuils à ajuster sur la tablette réelle (logs `face-gate` : leftEyeOpen / rightEyeOpen).
 */
const EYES_OPEN_MIN = 0.6;
const EYES_CLOSED_MAX = 0.3;
/** Images « fermées » exigées : une seule peut venir d'un reflet ou d'un flou. */
const MIN_CLOSED_FRAMES = 2;
const TIMEOUT_MS = 8000;
/** Déplacement maximal depuis le début, en part de la hauteur du visage. */
const MAX_DRIFT_RATIO = 0.35;

type FacePosition = {
  at: number;
  faceId: number | undefined;
  centerX: number;
  centerY: number;
  height: number;
};

export type BlinkSample = FacePosition & {
  leftEyeOpen: number | undefined;
  rightEyeOpen: number | undefined;
};

export type BlinkResult =
  | "close_eyes"
  | "open_eyes"
  | "passed"
  | "expired"
  | "face_changed";

export class BlinkChallenge {
  private start: FacePosition | null = null;
  private seenOpen = false;
  private closedFrames = 0;

  get active(): boolean {
    return this.start !== null;
  }

  begin(position: FacePosition): void {
    this.reset();
    this.start = position;
  }

  reset(): void {
    this.start = null;
    this.seenOpen = false;
    this.closedFrames = 0;
  }

  update(sample: BlinkSample): BlinkResult {
    const start = this.start;
    if (!start) return "expired";
    if (sample.at - start.at > TIMEOUT_MS) return this.finish("expired");
    if (this.isAnotherFace(start, sample)) return this.finish("face_changed");

    const { leftEyeOpen: left, rightEyeOpen: right } = sample;
    if (left != null && right != null) {
      if (left >= EYES_OPEN_MIN && right >= EYES_OPEN_MIN) {
        if (this.closedFrames >= MIN_CLOSED_FRAMES) return this.finish("passed");
        this.seenOpen = true;
        this.closedFrames = 0;
      } else if (this.seenOpen && left <= EYES_CLOSED_MAX && right <= EYES_CLOSED_MAX) {
        this.closedFrames += 1;
      }
    }
    return this.closedFrames >= MIN_CLOSED_FRAMES ? "open_eyes" : "close_eyes";
  }

  private finish(result: BlinkResult): BlinkResult {
    this.reset();
    return result;
  }

  private isAnotherFace(start: FacePosition, sample: FacePosition): boolean {
    if (start.faceId != null && sample.faceId != null && start.faceId !== sample.faceId) {
      return true;
    }
    const maxDrift = start.height * MAX_DRIFT_RATIO;
    return (
      Math.abs(sample.centerX - start.centerX) > maxDrift ||
      Math.abs(sample.centerY - start.centerY) > maxDrift
    );
  }
}
