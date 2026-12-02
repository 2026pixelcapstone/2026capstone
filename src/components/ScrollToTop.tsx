import { useLayoutEffect } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * 페이지를 옮기면 맨 위에서 시작(12-03) — BrowserRouter는 스크롤을 그대로 둬서, 목록 아래쪽 카드를 누르면
 * 다음 페이지도 그 높이에서 열렸다.
 * - 경로(pathname)가 바뀔 때만: ?tag=·?tab= 같은 주소 뒷부분만 바뀌면 그대로 둠(필터 누를 때 튀지 않게)
 * - 뒤로/앞으로(POP)는 건드리지 않음: 브라우저·페이지(커미션 목록 등)가 위치를 되돌림
 */
export default function ScrollToTop() {
  const { pathname } = useLocation()
  const navType = useNavigationType()
  useLayoutEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navType])
  return null
}
