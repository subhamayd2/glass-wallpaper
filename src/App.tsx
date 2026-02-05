/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable react-hooks/immutability */
import React, { useMemo, useState, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useControls, folder, Leva } from "leva";

/* ============================================
   SHADERS
============================================ */

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position =
      projectionMatrix *
      modelViewMatrix *
      vec4(position, 1.0);
  }
`;

const fragmentShader = `
  precision highp float;

  varying vec2 vUv;
  uniform sampler2D uTexture;

  uniform float uDistortion;
  uniform float uSpread;
  uniform float uStreaks;

  uniform float uWaveSharpness;
  uniform float uWaveStrength;

  uniform float uChromatic;

  uniform float uBlurStrength;
  uniform float uBlurMix;
  uniform float uNoise;
  uniform float uShine;

  float random(vec2 st) {
    return fract(
      sin(dot(st.xy, vec2(12.9898,78.233))) *
      43758.5453
    );
  }

  vec3 frostBlur(vec2 uv, float strength) {
    vec3 col = vec3(0.0);
    float radius = strength * 0.08;

    for(int i = 0; i < 64; i++) {
      float fi = float(i);
      float ang = fi * 6.2831 / 64.0;
      float r = sqrt(fi / 64.0);

      vec2 offset = vec2(
        cos(ang),
        sin(ang)
      ) * radius * r;

      col += texture2D(uTexture, uv + offset).rgb;
    }

    return col / 64.0;
  }

  void main() {
    vec2 uv = vUv;

    float wave = abs(sin(uv.x * uStreaks));
    float groove = pow(wave, uWaveSharpness) * uWaveStrength;

    float dx = uv.x - 0.5;
    float edgeMask = smoothstep(0.0, 0.5, abs(dx));
    float dir = (uv.x < 0.5) ? -1.0 : 1.0;

    uv.y += groove * uDistortion * edgeMask;
    uv.x += groove * uSpread * edgeMask * dir;

    uv = clamp(uv, 0.0, 1.0);

    vec2 ca = vec2(groove * uChromatic * dir, 0.0);

    float r = texture2D(uTexture, uv + ca).r;
    float g = texture2D(uTexture, uv).g;
    float b = texture2D(uTexture, uv - ca).b;

    vec3 baseColor = vec3(r,g,b);

    vec3 blurred = frostBlur(uv, uBlurStrength);
    vec3 color = mix(baseColor, blurred, uBlurMix);

    color += random(uv * 1200.0) * uNoise;

    float ribHighlight = groove * 0.45 * uShine;
    color += ribHighlight;

    gl_FragColor = vec4(color, 1.0);
  }
`;

/* ============================================
   PREVIEW CAMERA ZOOM CONTROLLER
============================================ */

function PreviewZoomController({ zoom }: { zoom: number }) {
  const { camera } = useThree();

  useFrame(() => {
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      (camera as THREE.OrthographicCamera).zoom = zoom;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}

/* ============================================
   GLASS PLANE (WORKING PRESETS)
============================================ */

function GlassPlane({
  texture,
  aspect
}: {
  texture: THREE.Texture;
  aspect: number;
}) {
  // ✅ Controls with setter
  const [controls, setControls] = useControls(() => ({
    Glass: folder({
      streaks: { value: 64, min: 10, max: 400 },

      waveSharpness: { value: 13, min: 1.0, max: 15.0 },
      waveStrength: { value: 0.4, min: 0.0, max: 3.0 },

      distortion: { value: 0.1, min: 0.0, max: 0.25 },
      spread: { value: 0.44, min: 0.0, max: 0.5 },

      chromatic: { value: 0.005, min: 0.0, max: 0.1 },

      blurStrength: { value: 0.12, min: 0.0, max: 2.0 },
      blurMix: { value: 0.46, min: 0.0, max: 1.0 },

      noise: { value: 0.005, min: 0.0, max: 0.1 },
      shine: { value: 0.38, min: 0.0, max: 1.0 }
    })
  }));

  // ✅ Expose preset function globally
  useEffect(() => {
    (window as any).applyPreset = (preset: any) => {
      setControls(preset);
    };
  }, [setControls]);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTexture: { value: texture },

        uDistortion: { value: controls.distortion },
        uSpread: { value: controls.spread },
        uStreaks: { value: controls.streaks },

        uWaveSharpness: { value: controls.waveSharpness },
        uWaveStrength: { value: controls.waveStrength },

        uChromatic: { value: controls.chromatic },

        uBlurStrength: { value: controls.blurStrength },
        uBlurMix: { value: controls.blurMix },

        uNoise: { value: controls.noise },
        uShine: { value: controls.shine }
      },
      vertexShader,
      fragmentShader
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texture]);

  useFrame(() => {
    material.uniforms.uDistortion.value = controls.distortion;
    material.uniforms.uSpread.value = controls.spread;
    material.uniforms.uStreaks.value = controls.streaks;

    material.uniforms.uWaveSharpness.value = controls.waveSharpness;
    material.uniforms.uWaveStrength.value = controls.waveStrength;

    material.uniforms.uChromatic.value = controls.chromatic;

    material.uniforms.uBlurStrength.value = controls.blurStrength;
    material.uniforms.uBlurMix.value = controls.blurMix;

    material.uniforms.uNoise.value = controls.noise;
    material.uniforms.uShine.value = controls.shine;
  });

  return (
    <mesh scale={[aspect, 1, 1]} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

/* ============================================
   EXPORTER
============================================ */

function Exporter({ width, height }: { width: number; height: number }) {
  const { gl, scene } = useThree();

  const exportFullRes = () => {
    const aspect = width / height;

    const exportCamera = new THREE.OrthographicCamera(
      -aspect,
      aspect,
      1,
      -1,
      0.1,
      10
    );
    exportCamera.position.z = 2;

    const target = new THREE.WebGLRenderTarget(width, height);

    gl.setRenderTarget(target);
    gl.render(scene, exportCamera);

    const pixels = new Uint8Array(width * height * 4);
    gl.readRenderTargetPixels(target, 0, 0, width, height, pixels);

    const flipped = new Uint8Array(pixels.length);
    const rowSize = width * 4;

    for (let y = 0; y < height; y++) {
      flipped.set(
        pixels.slice(y * rowSize, (y + 1) * rowSize),
        (height - 1 - y) * rowSize
      );
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d")!;
    const imgData = ctx.createImageData(width, height);
    imgData.data.set(flipped);
    ctx.putImageData(imgData, 0, 0);

    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/jpeg", 0.95);
    link.download = "nothing-glass-wallpaper.jpg";
    link.click();

    gl.setRenderTarget(null);
    target.dispose();
  };

  (window as any).exportWallpaper = exportFullRes;
  return null;
}

/* ============================================
   MAIN APP
============================================ */

export default function App() {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const [fileName, setFileName] = useState("");
  const [size, setSize] = useState({ w: 1080, h: 1920 });

  // Presets
  const presets = {
    Classic: {
      streaks: 64,
      waveSharpness: 13,
      waveStrength: 0.4,
      distortion: 0.1,
      spread: 0.44,
      chromatic: 0.005,
      blurStrength: 0.12,
      blurMix: 0.46,
      noise: 0.005,
      shine: 0.38
    },
    Rigged: {
      streaks: 96,
      waveSharpness: 3.1,
      waveStrength: 0.31,
      distortion: 0.05,
      spread: 0.16,
      chromatic: 0.005,
      blurStrength: 0.42,
      blurMix: 0.24,
      noise: 0.01,
      shine: 0.4
    },
    Fancy: {
        streaks: 40,
      waveSharpness: 4,
      waveStrength: 0.52,
      distortion: 0.10,
      spread: 0.5,
      chromatic: 0.0,
      blurStrength: 0.0,
      blurMix: 0.0,
      noise: 0.0,
      shine: 0.09
    }
  };

  const { previewZoom } = useControls({
    Preview: folder({
      previewZoom: { value: 300, min: 50, max: 500 }
    })
  });

  function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);

    const url = URL.createObjectURL(file);

    new THREE.TextureLoader().load(url, (tex) => {
      tex.flipY = true;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;

      setTexture(tex);

      setSize({
        w: tex.image.width,
        h: tex.image.height
      });
    });
  }

  function exportPNG() {
    (window as any).exportWallpaper?.();
  }

  const aspect = size.w / size.h;

  return (
    <div
      style={{
        width: "100vw",
        height: "100vh",
        background: "#050505",
        overflow: "hidden",
        fontFamily: "Inter, sans-serif"
      }}
    >
      <Leva collapsed theme={{ sizes: { rootWidth: "320px" } }} />

      {/* Toolbar */}
      <div
        style={{
          position: "absolute",
          bottom: 20,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 50,
          padding: "14px 16px",
          borderRadius: "20px",
          background: "rgba(255,255,255,0.06)",
          border: "1px solid rgba(255,255,255,0.12)",
          backdropFilter: "blur(20px)",
          display: "flex",
          flexDirection: "column",
          gap: "10px",
          width: "min(92vw, 420px)"
        }}
      >
        <h2 style={{ margin: 0, fontSize: "14px", color: "white" }}>
          Nothing Glass Generator
        </h2>

        {/* Presets */}
        <div style={{ display: "flex", gap: "8px" }}>
          {Object.keys(presets).map((p) => (
            <button
              key={p}
              onClick={() =>
                (window as any).applyPreset?.((presets as any)[p])
              }
              style={{
                flex: 1,
                padding: "8px",
                borderRadius: "12px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                background: "rgba(255,255,255,0.12)",
                color: "white"
              }}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Upload + Export */}
        <div style={{ display: "flex", gap: "10px" }}>
          <label
            style={{
              flex: 1,
              padding: "10px",
              borderRadius: "14px",
              background: "rgba(255,255,255,0.12)",
              color: "white",
              cursor: "pointer",
              textAlign: "center",
              fontSize: "13px"
            }}
          >
            Upload
            <input
              type="file"
              accept="image/*"
              onChange={handleUpload}
              style={{ display: "none" }}
            />
          </label>

          <button
            onClick={exportPNG}
            disabled={!texture}
            style={{
              flex: 1,
              padding: "10px",
              borderRadius: "14px",
              border: "none",
              cursor: texture ? "pointer" : "not-allowed",
              background: texture
                ? "linear-gradient(135deg,#fff,#999)"
                : "rgba(255,255,255,0.15)",
              color: "#000",
              fontWeight: 700,
              fontSize: "13px"
            }}
          >
            Export
          </button>
        </div>

        {fileName && (
          <p style={{ margin: 0, fontSize: "11px", color: "#777" }}>
            Loaded: {fileName}
          </p>
        )}
      </div>

      {/* Canvas */}
        {texture && (
            <>
      <Canvas orthographic camera={{ zoom: 200, position: [0, 0, 2] }}>
            <PreviewZoomController zoom={previewZoom} />
            <GlassPlane texture={texture} aspect={aspect} />
            <Exporter width={size.w} height={size.h} />
      </Canvas>
          </>
        )}

      {!texture && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "white",
            opacity: 0.5
          }}
        >
          Upload a wallpaper to start ✨
        </div>
      )}
    </div>
  );
}
