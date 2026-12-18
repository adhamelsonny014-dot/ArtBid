import { useContext } from "react";
import { AuthContext } from "../context/AuthContext";

/** Contract shared with Member 2: { user: { id, name, role } | null, loading, refresh }. */
export const useAuth = () => useContext(AuthContext);
