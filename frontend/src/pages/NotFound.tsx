import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { ShieldCheck, Home, ArrowRight } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname
    );
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="text-center max-w-md w-full bg-white p-8 rounded-2xl shadow-sm border border-gray-200">
        <h1 className="text-5xl font-black text-gray-900 mb-2">404</h1>
        <p className="text-lg font-bold text-gray-700 mb-1">Oops! Page not found</p>
        <p className="text-xs text-gray-500 mb-6 font-mono">
          {location.pathname}
        </p>

        <div className="flex flex-col gap-2.5">
          <Link
            to="/admin"
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs transition-colors shadow-xs"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Open Admin Dashboard (/admin)</span>
            <ArrowRight className="h-3.5 w-3.5 ml-auto" />
          </Link>
          <Link
            to="/"
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-gray-300 hover:bg-gray-50 text-gray-700 font-semibold text-xs transition-colors"
          >
            <Home className="h-4 w-4" />
            <span>Return to Home</span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
