import { useAuthStore } from "../store/authStore";
import { Navigate, Outlet } from "react-router-dom";

// 관리자 페이지 입장 시 검증
interface ProtectedRouteProps{
    allowedRoles: string[];
}

/** 'ROLE_ADMIN'·'ADMIN' 어느 쪽으로 적어도 같게 비교(서버 user.role은 'ADMIN'·'USER') */
const bare = (r: string) => r.replace(/^ROLE_/, '');

const ProtectedRoute = ({ allowedRoles }: ProtectedRouteProps) => {
    const { isLoggedIn, user } = useAuthStore();

    // 로그인 상태가 아닐 경우에는 로그인 페이지로
    if(!isLoggedIn){
        return <Navigate to = "/login" replace />;
    }
    // (12-02) 권한이 없으면 403 페이지로. user 정보가 아직 없으면 통과시키되, 실제 데이터는 서버(/api/admin/** → ADMIN)가 막음
    if (user?.role && !allowedRoles.map(bare).includes(bare(user.role))) {
        return <Navigate to="/403" replace />;
    }
    return <Outlet />;
}

export default ProtectedRoute;
