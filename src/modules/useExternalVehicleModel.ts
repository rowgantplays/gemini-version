// ─── React Hook for Reactive External GLB Vehicle Loading & Safe Fallback ───

import { useEffect, useMemo, useRef, useState } from 'react'
import type { VehicleDef } from '../../catalog'
import {
  getExternalModelConfig,
  loadGlbBlob,
  resolveVehicleCameraRig,
  subscribeExternalModelConfigs,
  type CameraRigOverride,
  type ExternalVehicleModelConfig,
} from './vehicleModelStore'
import {
  loadExternalVehicleModelFromUrl,
  parseExternalVehicleGlb,
  type LoadedExternalVehicleRig,
} from './vehicleModelManager'

export interface UseExternalVehicleModelResult {
  status: 'none' | 'loading' | 'ready' | 'error'
  rig: LoadedExternalVehicleRig | null
  config: ExternalVehicleModelConfig | null
  error: string | null
  cameraRig: CameraRigOverride
}

export function useExternalVehicleModel(
  vehicleId: string,
  def: VehicleDef,
): UseExternalVehicleModelResult {
  const [config, setConfig] = useState<ExternalVehicleModelConfig | null>(() =>
    getExternalModelConfig(vehicleId),
  )
  const [status, setStatus] = useState<'none' | 'loading' | 'ready' | 'error'>('none')
  const [rig, setRig] = useState<LoadedExternalVehicleRig | null>(null)
  const [error, setError] = useState<string | null>(null)

  const activeSourceKeyRef = useRef<string>('')
  const loadedRigRef = useRef<LoadedExternalVehicleRig | null>(null)

  // Sync config reactively from store when vehicleId changes or user edits in modal
  useEffect(() => {
    const sync = () => setConfig(getExternalModelConfig(vehicleId))
    sync()
    return subscribeExternalModelConfigs(sync)
  }, [vehicleId])

  const sourceKey =
    config && config.enabled && config.sourceRef
      ? `${vehicleId}::${config.sourceKind}::${config.sourceRef}`
      : ''

  // Load/parse GLB only when the source file itself changes (never on slider alignment tweaks!)
  useEffect(() => {
    if (!sourceKey || !config) {
      if (loadedRigRef.current) {
        loadedRigRef.current.dispose()
        loadedRigRef.current = null
      }
      activeSourceKeyRef.current = ''
      setRig(null)
      setStatus('none')
      setError(null)
      return
    }

    if (activeSourceKeyRef.current === sourceKey && loadedRigRef.current) {
      return
    }

    const abortCtrl = new AbortController()
    let cancelled = false
    setStatus('loading')
    setError(null)

    ;(async () => {
      let result
      if (config.sourceKind === 'idb') {
        const buf = await loadGlbBlob(config.sourceRef)
        if (cancelled) return
        if (!buf) {
          result = {
            ok: false as const,
            error: 'Stored .glb file not found in offline browser storage. Please re-import it.',
          }
        } else {
          result = await parseExternalVehicleGlb(buf, config)
        }
      } else {
        result = await loadExternalVehicleModelFromUrl(config.sourceRef, config, abortCtrl.signal)
      }

      if (cancelled) {
        if (result.ok) result.rig.dispose()
        return
      }

      if (loadedRigRef.current) {
        loadedRigRef.current.dispose()
        loadedRigRef.current = null
      }

      if (result.ok) {
        loadedRigRef.current = result.rig
        activeSourceKeyRef.current = sourceKey
        setRig(result.rig)
        setStatus('ready')
        setError(null)
      } else {
        activeSourceKeyRef.current = ''
        setRig(null)
        setStatus('error')
        setError(result.error)
      }
    })()

    return () => {
      cancelled = true
      abortCtrl.abort()
    }
    // Intentionally depend only on sourceKey so alignment tweaks call applyTransform() in-place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey])

  // Live transform updates (yaw, scale, target length, offsets) without re-parsing the GLB!
  useEffect(() => {
    if (loadedRigRef.current && config && config.enabled) {
      loadedRigRef.current.applyTransform(config)
    }
  }, [
    config?.enabled,
    config?.autoAligned,
    config?.targetLengthM,
    config?.scaleMultiplier,
    config?.yawOffsetDeg,
    config?.offsetX,
    config?.offsetY,
    config?.offsetZ,
    rig,
  ])

  // Clean GPU disposal when component unmounts
  useEffect(() => {
    return () => {
      if (loadedRigRef.current) {
        loadedRigRef.current.dispose()
        loadedRigRef.current = null
      }
    }
  }, [])

  const cameraRig = useMemo(() => resolveVehicleCameraRig(def, config), [def, config])

  return { status, rig, config, error, cameraRig }
}
