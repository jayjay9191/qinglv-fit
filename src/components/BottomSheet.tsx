import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function BottomSheet({ label, onClose, children }: {
  label: string; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; id: number } | null>(null);
  useLayoutEffect(() => {
    const el = dialog.current!;
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = 'hidden';
    el.showModal();
    // iOS can move the visual viewport without resizing the layout viewport.
    const viewport=window.visualViewport;
    const fit=()=>{
      if(!viewport || viewport.scale!==1){
        el.style.removeProperty('--keyboard-inset');
        el.style.removeProperty('--sheet-room');
        return;
      }
      const inset=Math.max(0,window.innerHeight-viewport.offsetTop-viewport.height);
      el.style.setProperty('--keyboard-inset',inset+'px');
      el.style.setProperty('--sheet-room',Math.max(0,viewport.height-8)+'px');
    };
    fit();
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
    return () => {
      viewport?.removeEventListener('resize',fit);
      viewport?.removeEventListener('scroll',fit);
      el.close();
      root.style.overflow = overflow;
    };
  }, []);
  const reset = () => {
    drag.current = null;
    const el = dialog.current!;
    el.style.transition = '';
    el.style.translate = '';
  };
  return <dialog ref={dialog} className="fit-sheet" aria-label={label}
    onCancel={e=>{ e.preventDefault(); onClose(); }}
    onClick={e=>{
      if(e.target!==e.currentTarget) return;
      const rect=e.currentTarget.getBoundingClientRect();
      if(e.clientY<rect.top || e.clientX<rect.left || e.clientX>rect.right) onClose();
    }}>
    <div className="flex h-7 shrink-0 touch-none cursor-grab items-center justify-center active:cursor-grabbing"
      data-grip="" aria-hidden
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={y:e.clientY,id:e.pointerId};
        dialog.current!.style.transition='none';
      }}
      onPointerMove={e=>{
        if(drag.current?.id!==e.pointerId) return;
        const diff=e.clientY-drag.current.y;
        dialog.current!.style.translate='0 '+Math.max(-6,diff < 0 ? diff/8 : diff)+'px';
      }}
      onPointerUp={e=>{
        if(drag.current?.id!==e.pointerId) return;
        if(e.clientY-drag.current.y>72) onClose();
        else reset();
      }} onLostPointerCapture={()=>{ if(dialog.current) reset(); }}>
      <span className="h-1 w-10 rounded-full bg-slate-300"/>
    </div>
    {children}
  </dialog>;
}
