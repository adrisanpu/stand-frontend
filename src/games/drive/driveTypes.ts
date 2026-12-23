import type { CrossConfig } from '../cross/crossTypes'

export type DriveFinishReason = 'collision' | 'offroad' | 'interrupted' | 'lag'

export type DriveObstacleKind = 'traffic_car' | 'roadworks' | 'barrier'

export type DriveSteerInput = -1 | 0 | 1

export type DriveLane = -1 | 0 | 1

export type DriveStageLabels = {
  distanceLabel?: string
  speedLabel?: string
  muteLabel?: string
  unmuteLabel?: string
  controlsHint?: string
  startLabel?: string
  retryLabel?: string
  webglLostTitle?: string
  webglUnavailableTitle?: string
  webglNoticeBody?: string
  retry3dLabel?: string
  steeringGroupLabel?: string
  steerLeftLabel?: string
  steerRightLabel?: string
}

export type DriveStageConfig = {
  configVersion: string
  courseSeed: number
  roadHalfWidth: number
  initialSpeed: number
  maxSpeed: number
  speedRampDistance: number
  backdropUrl?: string
  /** Optional runtime callbacks/UI overrides passed via OverlayGameHost config. */
  onDistanceProgress?: (distanceMeters: number) => void
  statusMessage?: string | null
  canStart?: boolean
  autoStart?: boolean
  startLabel?: string
  retryLabel?: string
  resetNonce?: number
  labels?: DriveStageLabels
}

export type DriveObstacle = {
  id: number
  kind: DriveObstacleKind
  lane: DriveLane
  x: number
  z: number
  width: number
  length: number
  speed: number
  colorVariant: number
}

export type DriveState = {
  distance: number
  speed: number
  carX: number
  carHeading: number
  wheelAngle: number
  roadCurvature: number
  nightProgress: number
  elapsedSeconds: number
  crashed: boolean
  crashReason: DriveFinishReason | null
  crashTime: number
  crashSpinDir: -1 | 1
  obstacles: DriveObstacle[]
  nextWaveZ: number
  nextWaveIndex: number
  nextObstacleId: number
  prevOpenLane: DriveLane
}

export type DriveStageResult = {
  distance: number
  finishReason: DriveFinishReason
  durationSeconds: number
}

export type DriveAttemptPhase =
  | 'ready'
  | 'starting'
  | 'playing'
  | 'submitting'
  | 'finished'
  | 'consumed_unrecoverable'
  | 'expired'
  | 'error'

export type DriveAttemptView = {
  crossConfig?: CrossConfig
  phase: DriveAttemptPhase
  attemptId?: string
  distance?: number
  finishReason?: DriveFinishReason
  rank?: number | null
  errorMessage?: string
  canRetryStart?: boolean
  canRetryFinish?: boolean
  interruptedRecovered?: boolean
}
