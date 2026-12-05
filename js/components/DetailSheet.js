const { createElement: h, useEffect, useRef, useState } = React;

const DISMISS_THRESHOLD = 120;
const ANIMATION_DURATION = 220;
const BACKDROP_MAX_OPACITY = 0.72;

export function DetailSheet({ title, ticker, tickerColor = "#8e8e93", headerRight, stackLevel = 0, onDismiss, children }) {
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartY = useRef(null);
  const dismissTimeout = useRef(null);
  const sheetRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
      if (dismissTimeout.current) window.clearTimeout(dismissTimeout.current);
    };
  }, []);

  useEffect(() => {
    const sheet = sheetRef.current;
    const scrollArea = scrollAreaRef.current;
    if (!sheet || !scrollArea) return;

    let touchStartY = null;
    let startedAtTop = false;
    let touchDragging = false;

    const handleTouchStart = (event) => {
      if (event.touches.length !== 1) {
        touchStartY = null;
        return;
      }

      touchStartY = event.touches[0].clientY;
      startedAtTop = scrollArea.scrollTop <= 1;
      touchDragging = false;
    };

    const handleTouchMove = (event) => {
      if (touchStartY === null || !startedAtTop || event.touches.length !== 1) return;

      const distance = event.touches[0].clientY - touchStartY;
      if (distance <= 0) return;

      event.preventDefault();
      touchDragging = true;
      setIsDragging(true);
      setDragOffset(distance);
    };

    const handleTouchEnd = (event) => {
      if (touchStartY === null) return;

      const touch = event.changedTouches[0];
      const distance = touch ? Math.max(0, touch.clientY - touchStartY) : 0;
      touchStartY = null;

      if (touchDragging) finishGesture(distance);
      touchDragging = false;
    };

    const handleTouchCancel = () => {
      touchStartY = null;
      touchDragging = false;
      setIsDragging(false);
      setDragOffset(0);
    };

    sheet.addEventListener("touchstart", handleTouchStart, { passive: true });
    sheet.addEventListener("touchmove", handleTouchMove, { passive: false });
    sheet.addEventListener("touchend", handleTouchEnd, { passive: true });
    sheet.addEventListener("touchcancel", handleTouchCancel, { passive: true });

    return () => {
      sheet.removeEventListener("touchstart", handleTouchStart);
      sheet.removeEventListener("touchmove", handleTouchMove);
      sheet.removeEventListener("touchend", handleTouchEnd);
      sheet.removeEventListener("touchcancel", handleTouchCancel);
    };
  }, []);

  const finishGesture = (distance) => {
    setIsDragging(false);

    if (distance >= DISMISS_THRESHOLD) {
      setDragOffset(window.innerHeight);
      if (dismissTimeout.current) window.clearTimeout(dismissTimeout.current);
      dismissTimeout.current = window.setTimeout(() => onDismissRef.current(), ANIMATION_DURATION);
    } else {
      setDragOffset(0);
    }
  };

  const startDrag = (event) => {
    if (event.pointerType === "touch" || event.button !== 0) return;
    dragStartY.current = event.clientY;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event) => {
    if (dragStartY.current === null) return;
    setDragOffset(Math.max(0, event.clientY - dragStartY.current));
  };

  const finishDrag = (event) => {
    if (dragStartY.current === null) return;

    const distance = Math.max(0, event.clientY - dragStartY.current);
    dragStartY.current = null;
    finishGesture(distance);
  };

  const cancelDrag = () => {
    dragStartY.current = null;
    setIsDragging(false);
    setDragOffset(0);
  };

  const activateHandle = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onDismissRef.current();
    }
  };

  const dragProgress = Math.min(dragOffset / window.innerHeight, 1);
  const backdropOpacity = BACKDROP_MAX_OPACITY * (1 - dragProgress);

  return h("div", {
    style: {
      position: "fixed",
      inset: 0,
      zIndex: 1000 + stackLevel,
      display: "flex",
      justifyContent: "center"
    }
  },
    h("div", {
      "aria-hidden": "true",
      style: {
        position: "absolute",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        background: `rgba(0, 0, 0, ${backdropOpacity})`,
        transition: isDragging ? "none" : `background-color ${ANIMATION_DURATION}ms ease-out`
      }
    }),
    h("section", {
      className: "detail-sheet-panel",
      ref: sheetRef,
      "aria-label": `${title} details`,
      style: {
        position: "relative",
        zIndex: 1,
        display: "flex",
        flexDirection: "column",
        width: "100%",
        maxWidth: 1240,
        height: "100dvh",
        minHeight: 0,
        overflow: "hidden",
        touchAction: "pan-y",
        background: "#000",
        transform: `translateY(${dragOffset}px)`,
        transition: isDragging ? "none" : `transform ${ANIMATION_DURATION}ms ease-out`
      }
    },
      h("header", {
        style: {
          flexShrink: 0,
          padding: "max(4px, env(safe-area-inset-top)) 16px 12px",
          background: "#000",
          borderBottom: "1px solid #2C2C2E"
        }
      },
        h("div", {
          className: "detail-sheet-handle",
          role: "button",
          tabIndex: 0,
          "aria-label": "Desliza hacia abajo para volver",
          onPointerDown: startDrag,
          onPointerMove: moveDrag,
          onPointerUp: finishDrag,
          onPointerCancel: cancelDrag,
          onKeyDown: activateHandle,
          style: {
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            height: 32,
            cursor: "grab",
            touchAction: "none",
            userSelect: "none"
          }
        },
          h("span", {
            style: {
              display: "block",
              width: 36,
              height: 5,
              borderRadius: 999,
              background: "#fff"
            }
          })
        ),
        h("div", {
          style: {
            display: "flex",
            alignItems: "center",
            gap: 12,
            minHeight: 42
          }
        },
          h("button", {
            className: "detail-sheet-back",
            type: "button",
            onClick: () => onDismissRef.current(),
            style: {
              flexShrink: 0,
              alignItems: "center",
              gap: 4,
              padding: "8px 4px",
              border: "none",
              background: "transparent",
              color: "#0A84FF",
              fontSize: 15,
              fontWeight: 400,
              lineHeight: 1,
              cursor: "pointer"
            }
          },
            h("span", { "aria-hidden": "true", style: { fontSize: 24, lineHeight: "16px" } }, "‹"),
            h("span", null, "Volver")
          ),
          h("div", { style: { minWidth: 0 } },
            h("div", {
              style: {
                overflow: "hidden",
                color: "#fff",
                fontSize: 18,
                fontWeight: 600,
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }
            }, title),
            ticker && h("div", {
              style: {
                marginTop: 2,
                color: tickerColor,
                fontSize: 12
              }
            }, ticker)
          ),
          headerRight && h("div", {
            style: {
              flexShrink: 0,
              marginLeft: "auto",
              color: "#636366",
              fontFamily: "monospace",
              fontSize: 10,
              textAlign: "right"
            }
          }, headerRight)
        )
      ),
      h("div", {
        ref: scrollAreaRef,
        style: {
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          overscrollBehavior: "contain",
          touchAction: "pan-y",
          padding: "16px 16px max(24px, env(safe-area-inset-bottom))",
          WebkitOverflowScrolling: "touch"
        }
      }, children)
    )
  );
}
