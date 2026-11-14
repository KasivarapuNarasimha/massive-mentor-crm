"use client";

import React, { useRef, useState, useCallback, useEffect } from "react";
import type { WorkflowNode, WorkflowEdge, WorkflowValidationResult } from "@/types/agent";
import { WorkflowNodeCard } from "./WorkflowNodeCard";

interface WorkflowCanvasProps {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  validationResult: WorkflowValidationResult | null;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onUpdateNodePosition: (nodeId: string, position: { x: number; y: number }) => void;
  onDeleteNode: (nodeId: string) => void;
  nodeExecutionStatusMap?: Record<string, "PENDING" | "RUNNING" | "COMPLETED" | "FAILED" | "PAUSED">;
}

const CARD_WIDTH = 280;
const CARD_HEIGHT = 140;

export function WorkflowCanvas({
  nodes,
  edges,
  validationResult,
  selectedNodeId,
  onSelectNode,
  onUpdateNodePosition,
  onDeleteNode,
  nodeExecutionStatusMap,
}: WorkflowCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Pan & Zoom state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 40, y: 40 });
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef({ x: 0, y: 0 });

  // Node Dragging state
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const dragStartRef = useRef<{ mouseX: number; mouseY: number; nodeX: number; nodeY: number }>({
    mouseX: 0,
    mouseY: 0,
    nodeX: 0,
    nodeY: 0,
  });

  // Calculate node stages from validationResult if available
  const stageByNodeId = React.useMemo(() => {
    const map = new Map<string, number>();
    if (validationResult?.stages) {
      validationResult.stages.forEach((stageNodes, stageIndex) => {
        stageNodes.forEach((nodeId) => map.set(nodeId, stageIndex));
      });
    }
    return map;
  }, [validationResult]);

  // Handle canvas background drag (pan)
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return; // Primary button only
    setIsPanning(true);
    panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    onSelectNode(null);
  };

  // Handle node drag start
  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return;

    setDraggingNodeId(nodeId);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      nodeX: node.position?.x ?? 50,
      nodeY: node.position?.y ?? 50,
    };
    onSelectNode(nodeId);
  };

  // Global mouse move & mouse up
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isPanning) {
        setPan({
          x: e.clientX - panStartRef.current.x,
          y: e.clientY - panStartRef.current.y,
        });
      } else if (draggingNodeId) {
        const deltaX = (e.clientX - dragStartRef.current.mouseX) / zoom;
        const deltaY = (e.clientY - dragStartRef.current.mouseY) / zoom;
        const newX = Math.round(Math.max(10, dragStartRef.current.nodeX + deltaX));
        const newY = Math.round(Math.max(10, dragStartRef.current.nodeY + deltaY));
        onUpdateNodePosition(draggingNodeId, { x: newX, y: newY });
      }
    };

    const handleMouseUp = () => {
      if (isPanning) setIsPanning(false);
      if (draggingNodeId) setDraggingNodeId(null);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isPanning, draggingNodeId, zoom, onUpdateNodePosition]);

  // Zoom controls
  const handleZoomIn = () => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))));
  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 40, y: 40 });
  };

  // Fit to screen
  const handleFitToScreen = () => {
    if (nodes.length === 0 || !containerRef.current) return;
    const xs = nodes.map((n) => n.position?.x ?? 50);
    const ys = nodes.map((n) => n.position?.y ?? 50);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs) + CARD_WIDTH;
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys) + CARD_HEIGHT;

    const graphWidth = maxX - minX + 80;
    const graphHeight = maxY - minY + 80;
    const containerWidth = containerRef.current.clientWidth;
    const containerHeight = containerRef.current.clientHeight;

    const newZoom = Math.min(
      1.2,
      Math.max(0.5, Math.min(containerWidth / graphWidth, containerHeight / graphHeight))
    );
    setZoom(Number(newZoom.toFixed(2)));
    setPan({
      x: Math.round((containerWidth - graphWidth * newZoom) / 2 - minX * newZoom + 40),
      y: Math.round((containerHeight - graphHeight * newZoom) / 2 - minY * newZoom + 40),
    });
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handleCanvasMouseDown}
      className="relative flex-1 w-full h-full min-h-[550px] overflow-hidden bg-slate-50/70 dark:bg-slate-950 select-none cursor-crosshair"
    >
      {/* Background Grid Pattern */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-40 dark:opacity-20">
        <defs>
          <pattern id="canvas-grid" width="30" height="30" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.5" className="fill-slate-400 dark:fill-slate-600" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#canvas-grid)" />
      </svg>

      {/* Floating Canvas Controls Overlay */}
      <div className="absolute bottom-5 left-5 z-20 flex items-center gap-1.5 p-1 rounded-xl bg-white/90 dark:bg-slate-900/90 backdrop-blur border border-slate-200 dark:border-slate-800 shadow-md">
        <button
          type="button"
          onClick={handleZoomIn}
          title="Zoom In"
          className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          title="Zoom Out"
          className="p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
          </svg>
        </button>
        <span className="px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:text-slate-400 font-mono">
          {Math.round(zoom * 100)}%
        </span>
        <div className="w-[1px] h-4 bg-slate-200 dark:bg-slate-800" />
        <button
          type="button"
          onClick={handleFitToScreen}
          title="Fit to Screen"
          className="px-2 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
        >
          Fit
        </button>
        <button
          type="button"
          onClick={handleResetZoom}
          title="Reset View"
          className="px-2 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
        >
          Reset
        </button>
      </div>

      {/* Canvas Transform Stage */}
      <div
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: "0 0",
          width: "3000px",
          height: "2000px",
          position: "absolute",
          top: 0,
          left: 0,
        }}
      >
        {/* SVG Bezier Edges Layer */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 10 }}>
          <defs>
            <marker
              id="workflow-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#6366f1" />
            </marker>
          </defs>

          {edges.map((edge) => {
            const source = nodes.find((n) => n.id === edge.source);
            const target = nodes.find((n) => n.id === edge.target);
            if (!source || !target) return null;

            const x1 = (source.position?.x ?? 50) + CARD_WIDTH;
            const y1 = (source.position?.y ?? 50) + CARD_HEIGHT / 2;
            const x2 = target.position?.x ?? 50;
            const y2 = (target.position?.y ?? 50) + CARD_HEIGHT / 2;

            const dx = Math.max(60, Math.abs(x2 - x1) * 0.5);
            const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

            return (
              <g key={edge.id || `${edge.source}->${edge.target}`}>
                {/* Glow/shadow path */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="#818cf8"
                  strokeWidth="6"
                  strokeOpacity="0.25"
                />
                {/* Main animated bezier path */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="#4f46e5"
                  strokeWidth="2.5"
                  strokeDasharray="6,4"
                  className="animate-pulse"
                  markerEnd="url(#workflow-arrow)"
                />
              </g>
            );
          })}
        </svg>

        {/* Nodes Layer */}
        <div className="absolute inset-0" style={{ zIndex: 15 }}>
          {nodes.map((node) => (
            <WorkflowNodeCard
              key={node.id}
              node={node}
              stageIndex={stageByNodeId.get(node.id)}
              isSelected={selectedNodeId === node.id}
              onSelect={onSelectNode}
              onDelete={onDeleteNode}
              onMouseDown={handleNodeMouseDown}
              executionStatus={nodeExecutionStatusMap?.[node.id]}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
