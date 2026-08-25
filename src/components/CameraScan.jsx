import { useEffect, useRef, useState } from 'react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { Modal } from './ui.jsx'

const BARCODE_FORMATS = [
  'ean_13', 'ean_8', 'code_128', 'code_39', 'code_93', 'itf', 'upc_a', 'upc_e', 'qr_code',
]

export default function CameraScan({ onDetected, onClose }) {
  const videoRef = useRef(null)
  const cbRef = useRef(onDetected)
  cbRef.current = onDetected
  const [state, setState] = useState('starting')
  const [engine, setEngine] = useState(null)

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('unsupported')
      return
    }

    let active = true
    let stream = null
    let raf = 0
    let nativeDetector = null
    let zxingReader = null
    let zxingControls = null

    const stop = () => {
      if (!active) return
      active = false
      cancelAnimationFrame(raf)
      if (stream) stream.getTracks().forEach((t) => t.stop())
      if (zxingControls && typeof zxingControls.stop === 'function') zxingControls.stop()
      if (zxingReader && typeof zxingReader.reset === 'function') zxingReader.reset()
    }

    const detectLoop = async () => {
      if (!active) return
      const video = videoRef.current
      if (video && video.readyState >= 2) {
        try {
          const codes = await nativeDetector.detect(video)
          if (codes.length > 0 && active) {
            cbRef.current(codes[0].rawValue)
            stop()
            return
          }
        } catch {
          // transient frame error — keep scanning
        }
      }
      raf = requestAnimationFrame(detectLoop)
    }

    async function start() {
      // 1) Fast native path (Chrome / Edge on desktop & Android).
      if ('BarcodeDetector' in window) {
        try {
          nativeDetector = new BarcodeDetector({ formats: BARCODE_FORMATS })
        } catch {
          nativeDetector = null
        }
      }

      if (nativeDetector) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false,
          })
          if (!active) {
            stream.getTracks().forEach((t) => t.stop())
            return
          }
          const video = videoRef.current
          video.srcObject = stream
          await video.play()
          setEngine('native')
          setState('scanning')
          raf = requestAnimationFrame(detectLoop)
          return
        } catch {
          nativeDetector = null
          stop()
        }
      }

      // 2) Fallback path — works on iOS Safari, Firefox, and everywhere else.
      zxingReader = new BrowserMultiFormatReader()
      setEngine('zxing')
      setState('scanning')
      try {
        zxingControls = await zxingReader.decodeFromConstraints(
          { video: { facingMode: 'environment' }, audio: false },
          videoRef.current,
          (result) => {
            if (result && active) {
              cbRef.current(result.getText())
              stop()
            }
          },
        )
        if (!active && zxingControls && typeof zxingControls.stop === 'function') {
          zxingControls.stop()
        }
      } catch {
        setState('denied')
      }
    }

    start()

    return stop
  }, [])

  return (
    <Modal title="Camera scan" onClose={onClose}>
      <div className="camera-wrap">
        <video ref={videoRef} className="camera-video" playsInline muted />
        <div className="camera-overlay">
          <div className="scan-frame" />
        </div>
        {state === 'starting' && (
          <div className="camera-status">Starting camera…</div>
        )}
        {state === 'scanning' && (
          <div className="camera-status camera-status-ok">
            Point the barcode at the camera
            {engine && <span className="camera-engine">{engine}</span>}
          </div>
        )}
        {state === 'unsupported' && (
          <div className="camera-status">
            Camera scanning isn&apos;t supported in this browser. Use a USB barcode scanner
            (plug in and scan — it types like a keyboard) or type the code below.
          </div>
        )}
        {state === 'denied' && (
          <div className="camera-status">
            Couldn&apos;t start the camera — permission was denied or no camera is available.
            Allow camera access. Note: camera requires a secure connection (HTTPS or
            localhost), so a phone on your Wi-Fi needs an HTTPS tunnel (e.g. ngrok).
          </div>
        )}
      </div>
      <p className="camera-tip">
        Hold the phone steady and fill the frame — EAN, Code 128/39, UPC and QR codes are
        supported.
      </p>
      <div className="camera-foot">
        <button className="btn btn-ghost" onClick={onClose}>Close</button>
      </div>
    </Modal>
  )
}
