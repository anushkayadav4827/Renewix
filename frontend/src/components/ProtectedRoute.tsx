import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { getCurrentFirebaseUser } from '../lib/firebaseAuth';

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    // Allow guest session or signed-in Firebase user seamlessly
    if (localStorage.getItem('renewix_guest_user') === 'true') {
      setIsAuthenticated(true);
      return;
    }

    getCurrentFirebaseUser()
      .then((u) => {
        if (u) {
          setIsAuthenticated(true);
        } else {
          localStorage.setItem('renewix_guest_user', 'true');
          setIsAuthenticated(true);
        }
      })
      .catch(() => {
        localStorage.setItem('renewix_guest_user', 'true');
        setIsAuthenticated(true);
      });
  }, []);

  if (isAuthenticated === null) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[#103D29]" />
      </div>
    );
  }

  return <>{children}</>;
}
