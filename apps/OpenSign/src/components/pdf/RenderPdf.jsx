import React, {
  useState,
  useRef,
  useCallback,
  useLayoutEffect,
  useEffect
} from "react";
import { Document, Page } from "react-pdf";
import {
  defaultWidthHeight,
  getContainerScale,
  handleWidgetResize,
  handleSignYourselfWidgetResize,
  isMobile,
  pendingButtonZoomScrollRef
} from "../../constant/Utils";
import Placeholder from "./Placeholder";
import Alert from "../../primitives/Alert";
import { useTranslation } from "react-i18next";
import usePdfPinchZoom from "../../hook/usePdfPinchZoom";
import { useDispatch, useSelector } from "react-redux";
import Guidelines from "./Guidelines";
import CanvasGuidelines from "./CanvasGuidelines";
import { useGuidelinesContext } from "../../context/GuidelinesContext";
import { toggleSidebar } from "../../redux/reducers/sidebarReducer";
import DragGuidelinesLayer from "./DragGridLinesLayer";
import { useDrop } from "react-dnd";
import WidgetsDragPreview from "./WidgetsDragPreview";
import { useScroll } from "../../context/ScrollPdfContext";

function RenderPdf(props) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { showGuidelines, showCanvasGuidelines } = useGuidelinesContext();
  // Ref to store per-page DOM elements for scroll-based page tracking & scroll
  const pageRefs = useRef({});
  // Ref to defer DnD drops that land on a page different from the current one
  const pendingDropRef = useRef(null);
  // Ref to suppress scroll-handler updates during programmatic scrolling
  const isScrollingToPage = useRef(false);
  // Stores the page number most recently set BY the scroll handler. The
  // page-change effect compares props.pageNumber against this value to detect
  // whether the change came from scrolling (skip programmatic scroll) or from
  // an external action like a thumbnail/chevron click (do programmatic scroll).
  // Using a page-number value instead of a boolean flag avoids a stuck-true
  // scenario: when React bails out of setPageNumber because the value hasn't
  // changed, no re-render fires and a boolean flag would never get reset.
  const lastScrollSetPage = useRef(null);
  // Ref tracking the last detected page – used to narrow the per-scroll scan
  const lastBestPage = useRef(1);
  // Pending requestAnimationFrame id for scroll throttling (null = none pending)
  const scrollRafId = useRef(null);
  const { scrollRef } = useScroll();
  // Internal count of total pages (set from Document onLoadSuccess)
  const [allPagesCount, setAllPagesCount] = useState(0);
  const isWidgetDrop = useRef(false);
  const [, drop] = useDrop({
    accept: "BOX",
    drop: (item, monitor) => {
      isWidgetDrop.current = true;
      setTimeout(() => {
        isWidgetDrop.current = false;
      }, 600);
      const offset = monitor.getClientOffset();
      // Multi-page: detect target page and swap #container to it
      if (allPagesCount > 1 && offset) {
        let targetPage = props.pageNumber;
        for (let i = 1; i <= allPagesCount; i++) {
          const el = pageRefs.current[i];
          if (el) {
            const rect = el.getBoundingClientRect();
            if (offset.y >= rect.top && offset.y <= rect.bottom) {
              targetPage = i;
              break;
            }
          }
        }
        if (targetPage !== props.pageNumber && props.setPageNumber) {
          // Defer: store drop info, update page, handle in useEffect
          props.setPageNumber(targetPage);
          pendingDropRef.current = {
            item,
            offset: { ...offset },
            targetPage
          };
          showGuidelines(false);
          return;
        }
      }
      props?.addPositionOfSignature(item, monitor);
      showGuidelines(false);
    }
  });

  // Handle deferred DnD drops after pageNumber updates
  useEffect(() => {
    if (pendingDropRef.current) {
      const { item, offset, targetPage } = pendingDropRef.current;
      pendingDropRef.current = null;
      // Swap #container to the target page element so the parent's
      // document.getElementById("container") picks up the correct rect
      const prevContainer = document.getElementById("container");
      const pageEl = pageRefs.current[targetPage];
      if (prevContainer) prevContainer.removeAttribute("id");
      if (pageEl) pageEl.id = "container";
      const mockMonitor = {
        getClientOffset: () => offset,
        getSourceClientOffset: () => offset,
        type: item?.text || "BOX"
      };
      props?.addPositionOfSignature(item, mockMonitor);
      // Restore: remove id from pageEl, React will reconcile on next render
      if (pageEl) pageEl.removeAttribute("id");
      if (prevContainer) prevContainer.id = "container";
      showGuidelines(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pageNumber]);

  const [scaledHeight, setScaledHeight] = useState();
  //check isGuestSigner is present in local if yes than handle login flow header in mobile view
  const isGuestSigner = localStorage.getItem("isGuestSigner");
  const scrollTriggerId = useSelector((state) => state.widget.scrollTriggerId);
  const isOpen = useSelector((state) => state.sidebar.isOpen);
  const pdfContainerRef = useRef(null);

  useEffect(() => {
    dispatch(toggleSidebar(false));
    return () => {
      dispatch(toggleSidebar(true));
    };
  }, []);

  // enable pinch to zoom only on actual pdf wrapper
  usePdfPinchZoom(scrollRef, props.scale, props.setScale, props.setZoomPercent);

  //handle auto scroll top when zoom from last page
  useLayoutEffect(() => {
    const el = scrollRef?.current;

    if (!el || !pendingButtonZoomScrollRef.current) return;

    const { newScrollLeft, newScrollTop } = pendingButtonZoomScrollRef.current;

    // Clamp values (important for last page issue)
    const maxScrollTop = el.scrollHeight - el.clientHeight;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;

    el.scrollTop = Math.min(newScrollTop, maxScrollTop);
    el.scrollLeft = Math.min(newScrollLeft, maxScrollLeft);

    // ✅ Clear after applying (VERY IMPORTANT)
    pendingButtonZoomScrollRef.current = null;
  }, [props.scale]); // 🔥 MUST depend on scale

  // Scroll-based page tracking: determine the most visible page on each scroll.
  // This replaces IntersectionObserver which had stale-closure and stale-ratio
  // bugs that caused pageNumber to get stuck (especially failing to return to
  // page 1 after scrolling away and back).
  useEffect(() => {
    if (allPagesCount <= 1 || !props.setPageNumber) return;
    const scrollerEl = scrollRef.current;
    // On mobile at default zoom (non-guest) the div height equals the full
    // content height so there is no overflow and the browser viewport scrolls.
    // We must listen on window; otherwise the scroll event never fires.
    // mobileNoScroll is true only before scaledHeight is calculated (i.e. the
    // very first render before page-1 loads).  At that point the div height is
    // undefined so it expands to fill all content and the window is the scroller.
    // Once scaledHeight is set the div has a fixed height, content overflows it,
    // and the div itself becomes the scroll container.
    const mobileNoScroll = isMobile && !isGuestSigner && !scaledHeight;
    if (!mobileNoScroll && !scrollerEl) return;

    const computeCurrentPage = () => {
      if (isScrollingToPage.current) return;
      const viewportTop = mobileNoScroll
        ? 0
        : scrollerEl.getBoundingClientRect().top;
      const viewportBottom = mobileNoScroll
        ? window.innerHeight
        : scrollerEl.getBoundingClientRect().bottom;

      let maxVisible = 0;
      let bestPage = null;

      // Start the scan a couple of pages before the last known page so that
      // fast upward scrolls are still caught, while avoiding a full O(n) walk.
      const startPage = Math.max(1, lastBestPage.current - 2);
      for (let i = startPage; i <= allPagesCount; i++) {
        const el = pageRefs.current[i];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        // Pages entirely below the viewport cannot be the best – stop early.
        if (rect.top > viewportBottom) break;
        const visibleTop = Math.max(rect.top, viewportTop);
        const visibleBottom = Math.min(rect.bottom, viewportBottom);
        const visible = Math.max(0, visibleBottom - visibleTop);
        if (visible > maxVisible) {
          maxVisible = visible;
          bestPage = i;
        }
      }

      // If the primary scan found nothing (e.g. after a programmatic jump to
      // a much earlier page that left lastBestPage stale), fall back to a
      // scan from page 1 up to startPage-1 so no page is missed.
      if (!bestPage && startPage > 1) {
        for (let i = 1; i < startPage; i++) {
          const el = pageRefs.current[i];
          if (!el) continue;
          const rect = el.getBoundingClientRect();
          if (rect.top > viewportBottom) break;
          const visibleTop = Math.max(rect.top, viewportTop);
          const visibleBottom = Math.min(rect.bottom, viewportBottom);
          const visible = Math.max(0, visibleBottom - visibleTop);
          if (visible > maxVisible) {
            maxVisible = visible;
            bestPage = i;
          }
        }
      }

      if (bestPage) {
        lastBestPage.current = bestPage;
        // Record the page number scroll is setting so the page-change effect
        // can distinguish this from an external (button/thumbnail) navigation.
        lastScrollSetPage.current = bestPage;
        // React bails out if the value hasn't changed, so no unnecessary
        // re-renders when calling setPageNumber with the same value.
        props.setPageNumber(bestPage);
      }
    };

    // Throttle via rAF: at most one computeCurrentPage per animation frame.
    const handleScroll = () => {
      if (scrollRafId.current !== null) return;
      scrollRafId.current = requestAnimationFrame(() => {
        scrollRafId.current = null;
        computeCurrentPage();
      });
    };

    const scrollTarget = mobileNoScroll ? window : scrollerEl;
    scrollTarget.addEventListener("scroll", handleScroll, {
      passive: true
    });
    // Run once on setup to set the correct initial page
    computeCurrentPage();
    return () => {
      scrollTarget.removeEventListener("scroll", handleScroll);
      if (scrollRafId.current !== null) {
        cancelAnimationFrame(scrollRafId.current);
        scrollRafId.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allPagesCount, props.pdfLoad, scaledHeight]);

  // Scroll to a specific page when pageNumber changes externally (e.g. thumbnail click)
  const prevPageRef = useRef(props.pageNumber);
  useEffect(() => {
    if (isWidgetDrop?.current === true) {
      prevPageRef.current = props?.pageNumber || 1;
      lastScrollSetPage.current = props?.pageNumber || 1;
      return;
    }
    // Detect whether this page change came from the scroll handler. If the new
    // pageNumber matches what scroll last set, this is a scroll-driven update
    // and we must NOT programmatically scroll (that would set isScrollingToPage
    // and suppress the next ~600 ms of scroll events).
    const wasFromScroll = props.pageNumber === lastScrollSetPage.current;

    // Only programmatically scroll when the page change was triggered by an
    // external action (thumbnail / chevron button) — NOT by the scroll handler
    // itself. Scrolling when the change already came from scrolling would set
    // isScrollingToPage=true and suppress the next ~600ms of scroll events.
    if (
      allPagesCount > 1 &&
      props.pageNumber !== prevPageRef.current &&
      !isScrollingToPage.current &&
      !wasFromScroll
    ) {
      const el = pageRefs.current[props.pageNumber];
      const sb = scrollRef.current;
      if (el && sb) {
        isScrollingToPage.current = true;
        const targetPage = props.pageNumber;
        const targetTop = el.offsetTop;
        smoothScrollTo(targetTop);
        setTimeout(() => {
          isScrollingToPage.current = false;
          // Update lastScrollSetPage to the page we just programmatically
          // scrolled to. Without this, lastScrollSetPage retains whatever page
          // the scroll handler last detected (e.g. page 3 after manual scroll)
          // and future button navigations back to that same page would be
          // incorrectly treated as scroll-driven and silently skipped.
          lastScrollSetPage.current = targetPage;
        }, 600);
      }
    }
    prevPageRef.current = props.pageNumber;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pageNumber, allPagesCount]);

  // handle signature block width and height according to screen
  const posWidth = (pos, pageNum) => {
    const containerScale = getContainerScale(
      props.pdfOriginalWH,
      pageNum || props.pageNumber,
      props.containerWH
    );
    const defaultWidth = defaultWidthHeight(pos.type).width;
    // const posWidth = pos.Width ? pos.Width : defaultWidth;
    // Garantizar que la firma digital nunca se dibuje por debajo del ancho estandar
    const finalWidth = pos.Width ? (pos.type === "signature" ? Math.max(pos.Width, defaultWidth) : pos.Width) : defaultWidth;
    return finalWidth * containerScale;
  };
  const posHeight = (pos, pageNum) => {
    const containerScale = getContainerScale(
      props.pdfOriginalWH,
      pageNum || props.pageNumber,
      props.containerWH
    );
    const defaultHeight = defaultWidthHeight(pos.type).height;
    // const posHeight = pos.Height || defaultWidthHeight(pos.type).height;
    // Garantizar que la firma digital nunca se dibuje por debajo del alto estandar
    const finalHeight = pos.Height ? (pos.type === "signature" ? Math.max(pos.Height, defaultHeight) : pos.Height) : defaultHeight;
    return finalHeight * containerScale;
  };

  // `smoothScrollTo` is used to provide smooth scrolling while focus on widget
  const smoothScrollTo = (targetY, duration = 500) => {
    const sb = scrollRef.current;
    if (!sb) return;

    // On non-guest mobile the outer div has full content height (no overflow).
    // In that case the window is the effective scroll container, so we must
    // use window.scrollTo to actually move the viewport.
    const isContainerScrollable = sb.scrollHeight > sb.clientHeight;
    const start = isContainerScrollable ? sb.scrollTop : window.scrollY;
    // For window scroll, targetY is a div-relative offset; convert to absolute.
    const absoluteTarget = isContainerScrollable
      ? targetY
      : sb.getBoundingClientRect().top + window.scrollY + targetY;
    const change = absoluteTarget - start;
    const startTime = performance.now();

    const animate = (now) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // easeInOutQuad
      const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      const scrollPos = start + change * ease;
      if (isContainerScrollable) {
        sb.scrollTo(sb.scrollLeft, scrollPos);
      } else {
        window.scrollTo(0, scrollPos);
      }
      if (t < 1) requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);
  };

  // `scrollToTarget` is used to focus on widget and scroll to top
  const scrollToTarget = useCallback(() => {
    // Get the scrollbar container ref
    const sb = scrollRef.current;
    // If there's no content element or no widget details, bail out
    if (!sb || !props.currWidgetsDetails) return;
    if (props?.scale > 1) return;
    // Use the widget's own page number when available; fall back to the
    // globally active page. Using props.pageNumber alone is wrong for
    // multi-page PDFs because the user may have scrolled to a different
    // page since the widget was placed.
    const widgetPage = props.currWidgetsDetails?.pageNumber ?? props.pageNumber;
    // The absolute Y position (relative to the document) where we want to scroll
    const yPosition = props?.currWidgetsDetails?.yPosition || 0;
    const containerScale = getContainerScale(
      props.pdfOriginalWH,
      widgetPage,
      props.containerWH
    );

    const targetTop = yPosition * containerScale;

    // Account for the header height + a little extra padding
    // Different header height if user is a guest signer
    const headerOffset = isGuestSigner ? 10 : 79;

    // In multi-page, add the page container's offset to the scroll position
    const pageEl = pageRefs.current[widgetPage];
    const pageOffset = pageEl ? pageEl.offsetTop : 0;
    const positionTop = pageOffset + targetTop - headerOffset;

    const pageIndex = widgetPage > 0 ? widgetPage - 1 : 0;
    const ogH = props.pdfOriginalWH[pageIndex]?.height;
    // Compare yPosition (PDF units) against ogH (also PDF units) to detect
    // widgets in the bottom quarter of the page. Using targetTop (pixels) vs
    // ogH (PDF units) would mix unit systems and produce incorrect results at
    // certain zoom levels.
    const isNearBottom = yPosition > ogH * 0.75;
    if (isNearBottom && !isGuestSigner) {
      smoothScrollTo(positionTop - 70);
    } else if (!isNearBottom && !isGuestSigner) {
      smoothScrollTo(positionTop - 80);
    } else {
      smoothScrollTo(positionTop);
    }

    // Highlight only the target widget; reset others to default border
    document.querySelectorAll(".signYourselfBlock").forEach((w) => {
      w.style.border =
        w.id === String(scrollTriggerId)
          ? "1.5px solid red" // active widget in red
          : "1.5px solid #007bff"; // others in blue
    });
  }, [
    scrollTriggerId,
    props.currWidgetsDetails?.yPosition,
    props.isShowModal,
    props.pdfOriginalWH,
    props.pageNumber
  ]);

  useLayoutEffect(() => {
    // Whenever scrollTriggerId changes, fire off the scroll in the next rAF
    // to ensure the DOM has painted/layout is stable before scrolling
    if (scrollTriggerId) {
      scrollToTarget();
    }
    // scrollToTarget is intentionally omitted: we only scroll once when
    // scrollTriggerId changes. Including it causes a cascade where pageNumber
    // updates during the animation re-trigger the scroll, sending the PDF all
    // the way to the last page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollTriggerId]);

  // calculate render height of pdf in mobile view
  const handlePageLoadSuccess = (page) => {
    if (isMobile) {
      const containerWidth = props.divRef.current.offsetWidth; // Get container width
      const viewport = page.getViewport({ scale: 1 });
      const scale = containerWidth / viewport.width; // Scale to fit container width
      const scaleHeight = viewport.height * scale;
      setScaledHeight(scaleHeight);
    }
  };

  // Helper: render widgets for a specific page number.
  // Creates per-page bound posWidth/posHeight so getContainerScale uses the
  // correct page, and filters widget data by that page.
  const renderWidgetsForPage = (pageNum) => {
    if (
      props.pdfLoad === false ||
      !props.containerWH?.width ||
      !props.pdfOriginalWH?.length
    )
      return null;

    const pagePosWidth = (pos) => posWidth(pos, pageNum);
    const pagePosHeight = (pos) => posHeight(pos, pageNum);
    const pageCalcFont = (pos) => {
      const w = pagePosWidth(pos);
      const h = pagePosHeight(pos);
      if (h === w || h < w) return `${h / 5}px`;
      else if (w < h) return `${w / 10}px`;
    };

    if (props.pdfRequest || props.isSelfSign) {
      // request sign, guest sign,
      return props.signerPos?.map((data, key) => {
        let checkSign = props.signedSigners
          ? props.signedSigners.filter(
              (sign) =>
                sign?.Id === data?.Id || sign?.objectId === data?.signerObjId
            )
          : [];
        return (
          checkSign.length === 0 &&
          data?.placeHolder?.map((placeData, plKey) => (
            <React.Fragment key={`${key}-${plKey}`}>
              {placeData.pageNumber === pageNum &&
                placeData.pos.map(
                  (pos, ind) =>
                    pos && (
                      <React.Fragment key={ind}>
                        <Placeholder
                          pos={pos}
                          handleWidgetResize={handleWidgetResize}
                          index={pageNum}
                          xyPosition={props.signerPos}
                          setXyPosition={props.setSignerPos}
                          data={data}
                          setIsResize={props.setIsResize}
                          isShowBorder={props.isSelfSign}
                          isAlllowModify={props.isAlllowModify}
                          signerObjId={props.signerObjectId}
                          isShowDropdown={true}
                          isNeedSign={props.pdfRequest}
                          isSelfSign={true}
                          isSignYourself={false}
                          posWidth={pagePosWidth}
                          posHeight={pagePosHeight}
                          isDragging={props.isDragging}
                          pdfDetails={props.pdfDetails}
                          unSignedWidgetId={props.unSignedWidgetId}
                          setCurrWidgetsDetails={props.setCurrWidgetsDetails}
                          uniqueId={props.uniqueId}
                          scale={props.scale}
                          containerWH={props.containerWH}
                          pdfOriginalWH={props.pdfOriginalWH}
                          pageNumber={pageNum}
                          ispublicTemplate={props.ispublicTemplate}
                          handleUserDetails={props.handleUserDetails}
                          isResize={props.isResize}
                          handleTabDrag={props.handleTabDrag}
                          handleStop={props.handleStop}
                          setUniqueId={props.setUniqueId}
                          setIsSelectId={props.setIsSelectId}
                          handleDeleteWidget={props.handleDeleteWidget}
                          setIsPageCopy={props.setIsPageCopy}
                          handleTextSettingModal={props.handleTextSettingModal}
                          handleCellSettingModal={props.handleCellSettingModal}
                          setIsCheckbox={props.setIsCheckbox}
                          isFreeResize={props.isSelfSign ? true : false}
                          isOpenSignPad={true}
                          assignedWidgetId={props.assignedWidgetId}
                          setCellCount={props.setCellCount}
                          setFontSize={props.setFontSize}
                          fontSize={props.fontSize}
                          fontColor={props.fontColor}
                          setFontColor={props.setFontColor}
                          setIsReqSignTourDisabled={
                            props.setIsReqSignTourDisabled
                          }
                          calculateFontsize={pageCalcFont}
                          currWidgetsDetails={props?.currWidgetsDetails}
                          handleNameModal={props?.handleNameModal}
                          widgetPageNum={placeData.pageNumber}
                          handleClosePrefillTour={props?.handleClosePrefillTour}
                          closeWidgetTour={props?.closeWidgetTour}
                        />
                      </React.Fragment>
                    )
                )}
            </React.Fragment>
          ))
        );
      });
    } else if (props.placeholder) {
      // placeholdersign document, draft document, create template, draft template
      return props.signerPos?.map((data, ind) => (
        <React.Fragment key={ind}>
          {data?.placeHolder &&
            data?.placeHolder.map((placeData, index) => (
              <React.Fragment key={index}>
                {placeData.pageNumber === pageNum &&
                  placeData.pos.map((pos) => (
                    <React.Fragment key={pos.key}>
                      <Placeholder
                        pos={pos}
                        setIsPageCopy={props.setIsPageCopy}
                        handleDeleteWidget={props.handleDeleteWidget}
                        handleTabDrag={props.handleTabDrag}
                        handleStop={props.handleStop}
                        handleWidgetResize={handleWidgetResize}
                        index={pageNum}
                        xyPosition={props.signerPos}
                        setXyPosition={props.setSignerPos}
                        data={data}
                        setIsResize={props.setIsResize}
                        setShowDropdown={props.setShowDropdown}
                        isShowBorder={true}
                        isPlaceholder={true}
                        setUniqueId={props.setUniqueId}
                        handleLinkUser={props.handleLinkUser}
                        isSignYourself={false}
                        posWidth={pagePosWidth}
                        posHeight={pagePosHeight}
                        isDragging={props.isDragging}
                        setIsValidate={props.setIsValidate}
                        setIsRadio={props.setIsRadio}
                        setIsCheckbox={props.setIsCheckbox}
                        setCurrWidgetsDetails={props.setCurrWidgetsDetails}
                        handleNameModal={props.handleNameModal}
                        uniqueId={props.uniqueId}
                        handleTextSettingModal={props.handleTextSettingModal}
                        handleCellSettingModal={props.handleCellSettingModal}
                        scale={props.scale}
                        containerWH={props.containerWH}
                        pdfOriginalWH={props.pdfOriginalWH}
                        pageNumber={pageNum}
                        setIsSelectId={props.setIsSelectId}
                        fontSize={props.fontSize}
                        setFontSize={props.setFontSize}
                        setCellCount={props.setCellCount}
                        fontColor={props.fontColor}
                        setFontColor={props.setFontColor}
                        isResize={props.isResize}
                        unSignedWidgetId={props.unSignedWidgetId}
                        isFreeResize={true}
                        calculateFontsize={pageCalcFont}
                        currWidgetsDetails={props?.currWidgetsDetails}
                        setRoleName={props?.setRoleName}
                        pdfDetails={props.pdfDetails}
                        setIsReqSignTourDisabled={
                          props.setIsReqSignTourDisabled
                        }
                        widgetPageNum={placeData.pageNumber}
                        closeWidgetTour={props?.closeWidgetTour}
                        handleClosePrefillTour={props?.handleClosePrefillTour}
                      />
                    </React.Fragment>
                  ))}
              </React.Fragment>
            ))}
        </React.Fragment>
      ));
    } else if (!props.pdfDetails?.[0]?.IsCompleted) {
      // signyourself flow
      return props.xyPosition?.map((data, ind) => (
        <React.Fragment key={ind}>
          {data.pageNumber === pageNum &&
            data.pos.map(
              (pos, id) =>
                pos && (
                  <Placeholder
                    key={id}
                    pos={pos}
                    setIsPageCopy={props.setIsPageCopy}
                    handleDeleteWidget={props.handleDeleteWidget}
                    handleTabDrag={props.handleTabDrag}
                    handleStop={props.handleStop}
                    handleWidgetResize={handleSignYourselfWidgetResize}
                    index={ind}
                    xyPosition={props.xyPosition}
                    setXyPosition={props.setXyPosition}
                    containerWH={props.containerWH}
                    isShowBorder={true}
                    isSignYourself={true}
                    posWidth={pagePosWidth}
                    posHeight={pagePosHeight}
                    isDragging={props.isDragging}
                    setIsCheckbox={props.setIsCheckbox}
                    setCurrWidgetsDetails={props.setCurrWidgetsDetails}
                    handleTextSettingModal={props.handleTextSettingModal}
                    handleCellSettingModal={props.handleCellSettingModal}
                    scale={props.scale}
                    pdfOriginalWH={props.pdfOriginalWH}
                    pageNumber={pageNum}
                    fontSize={props.fontSize}
                    setFontSize={props.setFontSize}
                    fontColor={props.fontColor}
                    setFontColor={props.setFontColor}
                    isResize={props.isResize}
                    setIsResize={props.setIsResize}
                    isFreeResize={true}
                    isOpenSignPad={true}
                    calculateFontsize={pageCalcFont}
                    currWidgetsDetails={props?.currWidgetsDetails}
                    setIsReqSignTourDisabled={props.setIsReqSignTourDisabled}
                    unSignedWidgetId={props.unSignedWidgetId}
                    handleNameModal={props.handleNameModal}
                    widgetPageNum={data.pageNumber}
                    handleClosePrefillTour={props?.handleClosePrefillTour}
                    closeWidgetTour={props?.closeWidgetTour}
                  />
                )
            )}
        </React.Fragment>
      ));
    }
    return null;
  };

  const pdfDataBase64 = `data:application/pdf;base64,${props.pdfBase64Url}`;

  const totalPages = allPagesCount || 1;

  return (
    <>
      {props.successEmail && (
        <Alert type={"success"}>{t("success-email-alert")}</Alert>
      )}
      <div
        ref={scrollRef}
        style={{
          position: "relative",
          boxShadow: "rgba(17, 12, 46, 0.15) 0px 48px 100px 0px",
          height: isMobile
            ? isGuestSigner
              ? window.innerHeight - 49
              : scaledHeight
            : `${window.innerHeight}px`,
          zIndex: 0,
          overflowY: "auto",
          overflowX: props.scale === 1 ? "hidden" : "auto",
          touchAction: isMobile ? "pan-x pan-y" : undefined
        }}
      >
        {/* ✅ Spacer — expands to real scaled dimensions so scrollbars work */}
        <div
          style={
            isMobile
              ? {
                  width: props.containerWH?.width * props.scale,
                  minHeight: "100%",
                  position: "relative"
                }
              : undefined
          }
        >
          <div
            data-tut={isMobile ? "reactourForth" : undefined}
            className={
              isMobile
                ? `${isGuestSigner ? "30px" : ""} border-[0.1px] border-[#ebe8e8] relative`
                : "relative"
            }
            data-pdf-transform-target
            style={{
              cursor: "default",
              // ✅ top left so content expands into spacer — scroll handles horizontal
              width: props.containerWH?.width,
              transform: `scale(${props?.scale || 1})`, // ✅ both platforms
              transformOrigin: "top left",
              position: "absolute",
              top: 0,
              left: 0
            }}
            ref={(node) => {
              pdfContainerRef.current = node;
              drop && drop(node);
            }}
          >
            <Document
              error={<p className="mx-2">{t("failed-to-load-refresh-page")}</p>}
              onLoadError={(e) => {
                console.log("PDF load error", e);
                props.setPdfLoad(false);
              }}
              loading={t("loading-doc")}
              onLoadSuccess={(pdf) => {
                setAllPagesCount(pdf.numPages);
                props.setPdfLoad(true);
                props.pageDetails(pdf);
              }}
              onClick={(e) => {
                // Don't deselect when clicking on a widget — widgets are now
                // inside per-page containers within <Document>, so their click
                // events bubble here. Without this guard the widget's own
                // setCurrWidgetsDetails(pos) is immediately overwritten by {}.
                if (e.target.closest(".signYourselfBlock")) return;
                props.setCurrWidgetsDetails && props.setCurrWidgetsDetails({});
                showGuidelines(false);
                showCanvasGuidelines(false);
              }}
              file={pdfDataBase64}
            >
              {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                (pageNum) => (
                  <div
                    key={pageNum}
                    ref={(el) => {
                      pageRefs.current[pageNum] = el;
                    }}
                    data-page-number={pageNum}
                    id={pageNum === props.pageNumber ? "container" : undefined}
                    className="relative"
                    style={
                      pageNum < totalPages
                        ? { marginBottom: "14px" }
                        : undefined
                    }
                  >
                    {renderWidgetsForPage(pageNum)}
                    <Page
                      key={`page_${pageNum}`}
                      onLoadSuccess={
                        pageNum === 1 ? handlePageLoadSuccess : undefined
                      }
                      width={props.containerWH.width}
                      scale={1}
                      className={
                        isMobile ? "select-none touch-callout-none" : "-z-[1]"
                      }
                      pageNumber={pageNum}
                      renderAnnotationLayer={false}
                      renderTextLayer={false}
                      onGetAnnotationsError={(error) => {
                        console.log("annotation error", error);
                      }}
                    />
                    {/* Guidelines are mounted on every page. Each page
                      registers its own guideline refs. showGuidelines()
                      targets the correct page via direct DOM manipulation
                      to avoid React re-renders. */}
                    <Guidelines pageNumber={pageNum} />
                  </div>
                )
              )}
            </Document>
            {/* Extra space below the last page so that widgets near the
              bottom can be scrolled above the signing modal */}
            {scrollTriggerId && (
              <div style={{ height: "70vh", pointerEvents: "none" }} />
            )}
            <DragGuidelinesLayer
              showCanvasGuidelines={showCanvasGuidelines}
              canvasContainerRef={pdfContainerRef}
              posWidth={posWidth}
              posHeight={posHeight}
              isSignYourself={props.signerPos?.length > 0 ? true : false}
              scale={props.scale}
              currWidgetsDetails={props?.currWidgetsDetails}
              pageNumber={props.pageNumber}
              containerWH={props.containerWH}
              pdfOriginalWH={props.pdfOriginalWH}
            />
            <CanvasGuidelines />
            <WidgetsDragPreview
              posWidth={posWidth}
              posHeight={posHeight}
              isSignYourself={props.signerPos?.length > 0 ? true : false}
              uniqueId={props?.uniqueId}
              data={props?.signerPos?.find((x) => x.Id === props?.uniqueId)}
              isNeedSign={props?.pdfRequest}
              pdfOriginalWH={props.pdfOriginalWH}
              pageNumber={props.pageNumber}
              containerWH={props.containerWH}
              scale={props?.scale}
              canvasContainerRef={scrollRef}
            />
          </div>
        </div>
      </div>
    </>
  );
}

export default RenderPdf;
