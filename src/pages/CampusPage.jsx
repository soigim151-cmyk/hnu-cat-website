import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { NoToneMapping } from 'three'
import gsap from 'gsap'
import CampusScene from '../components/CampusScene.jsx'
import MapScene from '../components/MapScene.jsx'
import { VIEW_MODE } from '../components/viewMode.js'
import { CAMPUS_MODEL_URL } from '../components/campusModel.js'
import CampusLoader from '../components/CampusLoader.jsx'
import CatGallery from '../components/CatGallery.jsx'
import DialogScene from '../components/DialogScene.jsx'
import CastScene from '../components/CastScene.jsx'
import { DIALOGUES } from '../data/dialogues.js'
import { BUILDINGS } from '../data/buildings.js'
import { STORY, ITEMS } from '../data/story.js'
import { QuestBar, Inventory, ItemViewer, Confirm, PlaceNote, Toast } from '../components/StoryUI.jsx'
import { FinalQuest, Finale } from '../components/Finale.jsx'
import { m56Gift } from '../data/m56Scene.js'
import { gateScene } from '../data/gateScene.js'
import Comic from '../components/Comic.jsx'
import { COMIC_ON } from '../data/comic.js'
import { playSfx, playBgm, stopBgm } from '../components/sfx.js'
import './CampusPage.css'

export default function CampusPage({ onBack }) {
  const stageRef = useRef(null)
  const [ready, setReady] = useState(false) // 3D 모델 준비 완료
  const [revealed, setRevealed] = useState(false) // 로딩 화면이 끝나고 캠퍼스 등장
  const [dragging, setDragging] = useState(false)
  const [pointing, setPointing] = useState(false) // 건물 위에 마우스가 있음
  // ── 스토리 진행 (저장하지 않음: 처음으로 가면 초기화) ──
  const [done, setDone] = useState([]) // 이야기를 끝낸 장소 id (순서대로)
  const [items, setItems] = useState({}) // 보관함: { 아이템 id: 'have' | 'used' }
  const [likes, setLikes] = useState({}) // 호감도: { 인물: 하트 수 }
  const [comic, setComic] = useState(COMIC_ON) // 들어오자마자 시작 만화 (지도는 그동안 뒤에서 불러옴)
  const [final, setFinal] = useState(null) // 마지막 퀘스트 · 엔딩 { step: 'quest' | 'ending', message }
  const [bagNew, setBagNew] = useState(false)
  const [viewItem, setViewItem] = useState(null)
  const [confirmBack, setConfirmBack] = useState(false)
  const [note, setNote] = useState(null) // 아직 대화가 없는 장소의 안내 창
  const [toast, setToast] = useState(null)
  const doneIds = useMemo(() => new Set(done), [done])
  const stepNow = done.length
  const nextId = STORY[stepNow]?.id ?? null
  const nextB = BUILDINGS.find((b) => b.id === nextId)
  const nameOf = (b) => (b.number ? `${b.name} (${b.number}번)` : b.name)
  // 받침이 있으면 '이', 없으면 '가'
  const iga = (w) => {
    const c = w.charCodeAt(w.length - 1) - 0xac00
    return c >= 0 && c < 11172 && c % 28 ? '이' : '가'
  }

  // 알림: 새 알림이 오면 이전 알림(과 이어서 띄우려던 알림)은 취소
  const toastTimer = useRef(null)
  const laterTimer = useRef(null)
  const showToast = useCallback((t, ms = 2600, then) => {
    clearTimeout(toastTimer.current)
    clearTimeout(laterTimer.current)
    setToast(t)
    toastTimer.current = setTimeout(() => setToast(null), ms)
    if (then) {
      laterTimer.current = setTimeout(() => {
        setToast(then)
        toastTimer.current = setTimeout(() => setToast(null), 2600)
      }, ms + 200)
    }
  }, [])
  useEffect(
    () => () => {
      clearTimeout(toastTimer.current)
      clearTimeout(laterTimer.current)
    },
    [],
  )

  // 장소 이야기를 끝까지 봄 → 다음 장소 열기 + 아이템
  const finishPlace = useCallback(
    (id, extra = {}) => {
      if (id !== nextId) return // 이미 끝낸 장소를 다시 본 경우 (호감도도 처음 한 번만)
      if (extra.likes) {
        setLikes((m) => {
          const n = { ...m }
          Object.entries(extra.likes).forEach(([k, v]) => (n[k] = Math.min(5, (n[k] || 0) + v)))
          return n
        })
      }
      // 장소 기본 결과 + 대화 중 선택에 따른 결과 (예: 참치김밥을 줬는지)
      const base = STORY[stepNow]
      const st = { ...base, get: [...(base.get || []), ...(extra.get || [])], use: [...(base.use || []), ...(extra.use || [])] }
      setDone((d) => [...d, id])
      if (st.get?.length || st.use?.length) {
        setItems((m) => {
          const n = { ...m }
          st.get?.forEach((k) => (n[k] = 'have'))
          st.use?.forEach((k) => n[k] && (n[k] = 'used'))
          return n
        })
      }
      const got = st.get?.[0] && ITEMS[st.get[0]]
      const after = STORY[stepNow + 1] && BUILDINGS.find((b) => b.id === STORY[stepNow + 1].id)
      if (got) {
        setBagNew(true)
        playSfx('item')
        showToast(
          { img: got.img, text: st.get.length > 1 ? `보관함에 아이템 ${st.get.length}개가 들어왔어요!` : `보관함에 ${got.name}${iga(got.name)} 들어왔어요!` },
          3200,
          after && { text: `다음 장소가 열렸어요: ${nameOf(after)}` },
        )
      } else if (after) showToast({ text: `다음 장소가 열렸어요: ${nameOf(after)}` })
      // 마지막 장소: 지도로 돌아오면 마지막 퀘스트가 이어짐
      // 책갈피가 있으면: 고맙다는 말을 적는 마지막 퀘스트 → 신전이와 책갈피 이야기 → 엔딩
      // 책갈피가 없으면: 퀘스트 없이 바로 엔딩 크레딧
      else setTimeout(() => setFinal(itemsRef.current.bookmark === 'have' ? { step: 'quest' } : { step: 'ending', message: '' }), 900)
    },
    [nextId, stepNow, showToast],
  )

  // 선택한 장소 → 대화가 있으면 대화 화면, 없으면 짧은 안내
  // 건물 번호 표시 (기본은 꺼짐, 선택은 기억)
  const [showNumbers, setShowNumbers] = useState(() => {
    try {
      return localStorage.getItem('hnu-numbers') === '1'
    } catch {
      return false
    }
  })
  const toggleNumbers = () => {
    playSfx('select')
    setShowNumbers((v) => {
      try {
        localStorage.setItem('hnu-numbers', v ? '0' : '1')
      } catch {
        /* 저장 못 해도 괜찮음 */
      }
      return !v
    })
  }

  const [talk, setTalk] = useState(null) // { id, dialog, startAt }

  // 지도 화면 배경 음악 (대화 중에는 장소 음악이 대신 나옴)
  useEffect(() => {
    if (revealed && !talk && !comic) playBgm('map', undefined, 1.2)
  }, [revealed, talk, comic])
  useEffect(() => () => stopBgm(0.3), [])
  // 브라우저는 화면을 한 번 눌러야 소리를 낼 수 있음 → 첫 터치에 소리 깨우기
  useEffect(() => {
    const wake = () => playSfx('none')
    window.addEventListener('pointerdown', wake, { once: true })
    return () => window.removeEventListener('pointerdown', wake)
  }, [])
  const resumeRef = useRef({}) // 장소별: 중간에 닫았을 때 다시 시작할 위치
  const itemsRef = useRef(items)
  itemsRef.current = items
  const setSelectedBuilding = useCallback((b) => {
    if (!b) return
    playSfx('select')
    if (DIALOGUES[b.id])
      setTalk({
        id: b.id,
        // 쪽문: 린튼공원에서 참치김밥을 줬는지에 따라 이야기가 달라짐
        dialog: b.id === 'side-gate' ? gateScene(itemsRef.current.kimbap === 'used') : DIALOGUES[b.id],
        startAt: resumeRef.current[b.id],
      })
    else setNote(b)
  }, [])
  // 순서가 아닌 장소를 누름
  const handleLocked = useCallback(
    (b) => {
      playSfx('deny')
      if (nextB) showToast({ text: `아직 ${b.name}에는 갈 수 없어요. 지금은 ${nameOf(nextB)} 차례예요!` })
    },
    [nextB, showToast],
  )
  const closeTalk = useCallback(
    (completed, resume, extra) => {
      const id = talk?.id
      setTalk(null)
      if (!id) return
      resumeRef.current[id] = completed === true ? undefined : resume || undefined
      if (completed === true) finishPlace(id, extra)
    },
    [talk, finishPlace],
  )

  // 드래그 안내: 캠퍼스가 나타나면 잠깐 보여주고, 처음 드래그하거나 6초 지나면 사라짐
  const [dragHint, setDragHint] = useState(false)
  useEffect(() => {
    if (!revealed) return
    const show = setTimeout(() => setDragHint(true), 900)
    const hide = setTimeout(() => setDragHint(false), 6900)
    return () => {
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [revealed])
  // 드래그를 시작하면 안내 숨김
  const handleDragChange = useCallback((d) => {
    setDragging(d)
    if (d) setDragHint(false)
  }, [])

  const handleReady = useCallback(() => setReady(true), [])
  const handleLoaderDone = useCallback(() => setRevealed(true), [])

  // 등장 전 상태: 투명 + 살짝 작게
  useLayoutEffect(() => {
    gsap.set(stageRef.current, { opacity: 0, scale: 0.94 })
  }, [])

  // 로딩 화면이 끝나면(최소 3초) → 부드럽게 등장
  useEffect(() => {
    if (!revealed) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tween = gsap.to(stageRef.current, {
      opacity: 1,
      scale: 1,
      duration: reduce ? 0.3 : 1.1,
      ease: 'expo.out',
    })
    return () => tween.kill()
  }, [revealed])

  return (
    <main className="campus">
      {/* 처음(시작 페이지)으로 돌아가기 */}
      <button type="button" className={`campus__back${revealed ? ' is-shown' : ''}`} onClick={() => (playSfx('pop'), setConfirmBack(true))} aria-label="처음으로 돌아가기">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
        처음으로
      </button>
      <section className="campus__map">
      <div ref={stageRef} className={`campus__stage${dragging ? ' is-dragging' : ''}${pointing ? ' is-pointing' : ''}`}>
        <Canvas
          frameloop="demand" // 움직임이 있을 때만 다시 그림 (배터리·발열 절약)
          dpr={[1, 1.75]} // 고해상도 화면에서도 최대 1.75배까지만
          flat // 톤매핑 끔 → 텍스처 원래 색 그대로
          gl={{ antialias: true, alpha: true, toneMapping: NoToneMapping }}
          camera={{ fov: 28, position: [0, 1, 1] }}
          resize={{ offsetSize: true }} // 등장 애니메이션의 scale 이 캔버스 크기 계산에 끼어들지 않도록
        >
          <Suspense fallback={null}>
            {VIEW_MODE === 'map' ? (
              <MapScene
                onReady={handleReady}
                onDragChange={handleDragChange}
                dragging={dragging}
                onSelectBuilding={setSelectedBuilding}
                onPointingChange={setPointing}
                nextId={nextId}
                doneIds={doneIds}
                showNumbers={showNumbers}
                onLockedClick={handleLocked}
              />
            ) : (
              <CampusScene
                url={CAMPUS_MODEL_URL}
                onReady={handleReady}
                onDragChange={handleDragChange}
                dragging={dragging}
                onSelectBuilding={setSelectedBuilding}
                onPointingChange={setPointing}
              />
            )}
          </Suspense>
        </Canvas>
      </div>

      <CampusLoader ready={ready} hidden={revealed} onDone={handleLoaderDone} />

      <div className={`campus__drag-hint${dragHint ? ' is-shown' : ''}`} aria-hidden="true">
        <span className="campus__drag-icon">
          <span>‹</span>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V12m0-.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.6-2.2L5 16.5a1.6 1.6 0 0 1 2.4-2.1L8 15" />
          </svg>
          <span>›</span>
        </span>
        드래그해서 둘러보기
      </div>

      {/* 건물 번호 켜기/끄기 */}
      <button
        type="button"
        className={`campus__numbers${revealed && !talk ? ' is-shown' : ''}${showNumbers ? ' is-on' : ''}`}
        onClick={toggleNumbers}
        aria-pressed={showNumbers}
      >
        <span className="campus__numbers-switch" aria-hidden="true" />
        건물 번호
      </button>

      {/* 아래 화면(고양이 갤러리)으로 이동 */}
      <button
        type="button"
        className={`campus__to-gallery${revealed ? ' is-shown' : ''}`}
        onClick={() => document.getElementById('cat-gallery')?.scrollIntoView({ behavior: 'smooth' })}
      >
        고양이 사진 보기 ↓
      </button>
      </section>

      {revealed && <CatGallery />}

      {/* 스토리 UI */}
      <QuestBar step={stepNow} total={STORY.length} place={nextB && nameOf(nextB)} shown={revealed && !talk} />
      <Inventory
        items={items}
        likes={likes}
        isNew={bagNew}
        shown={revealed && !talk}
        onOpen={() => setBagNew(false)}
        onPick={setViewItem}
      />
      <Toast toast={talk ? null : toast} />
      {viewItem && <ItemViewer id={viewItem} state={items[viewItem]} onClose={() => setViewItem(null)} />}
      {note && (
        <PlaceNote
          name={nameOf(note)}
          note={STORY.find((s) => s.id === note.id)?.note}
          onDone={() => {
            setNote(null)
            finishPlace(note.id)
          }}
        />
      )}
      {comic && <Comic onDone={() => setComic(false)} />}
      {final?.step === 'quest' && <FinalQuest onDone={(message) => setFinal({ step: 'gift', message })} />}
      {/* 신전이의 선물 고민 → 책갈피 → 엔딩 크레딧 */}
      {final?.step === 'gift' && (
        <CastScene
          dialog={m56Gift(items.bookmark === 'have')}
          onClose={() => setFinal((f) => ({ step: 'ending', message: f?.message }))}
        />
      )}
      {final?.step === 'ending' && (
        <Finale
          message={final.message}
          onClose={() => setFinal(null)}
          onGallery={() => {
            setFinal(null)
            setTimeout(() => document.getElementById('cat-gallery')?.scrollIntoView({ behavior: 'smooth' }), 300)
          }}
        />
      )}
      {confirmBack && (
        <Confirm
          title="처음 화면으로 돌아갈까요?"
          desc="지금까지 진행한 이야기와 보관함 아이템은 저장되지 않고 모두 사라져요."
          no="계속하기"
          yes="처음으로"
          onNo={() => setConfirmBack(false)}
          onYes={onBack}
        />
      )}

      {talk &&
        (talk.dialog.cast ? (
          <CastScene dialog={talk.dialog} onClose={closeTalk} startAt={talk.startAt} />
        ) : (
          <DialogScene dialog={talk.dialog} onClose={closeTalk} />
        ))}
    </main>
  )
}
