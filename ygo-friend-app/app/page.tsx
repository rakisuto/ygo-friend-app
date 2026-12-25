import Navbar from './components/Navbar';
import Link from 'next/link';
import { NAV_LINKS } from '@/lib/nav';

const linkStyle: React.CSSProperties = {
  display: 'block',
  padding: '14px 20px',
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: '10px',
  color: '#1e293b',
  fontSize: '1rem',
  fontWeight: 500,
  textAlign: 'center',
  textDecoration: 'none',
  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
};

export default function TopPage() {
  return (
    <>
      <Navbar />
      <main
        style={{
          minHeight: 'calc(100vh - 52px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '2rem',
          padding: '2rem 1rem',
          backgroundImage: 'url(/img/bg_1.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        <h1
          className="reisho"
          style={{
            fontSize: 'clamp(2.5rem, 10vw, 4.5rem)',
            fontWeight: 'normal',
            color: '#ffffff',
            textAlign: 'center',
            letterSpacing: '0.08em',
            textShadow: '0 2px 12px rgba(0,0,0,0.7), 0 0 40px rgba(0,0,0,0.4)',
          }}
        >
          マスターデュエル身内戦
        </h1>

        <img
          src="/img/logo-remove.png"
          alt="Yu-Gi-Oh! Master Duel"
          style={{
            width: '100%',
            maxWidth: '400px',
            height: 'auto',
          }}
        />

        <nav
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            width: '100%',
            maxWidth: '320px',
          }}
        >
          {NAV_LINKS.map(link =>
            link.external ? (
              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" style={{ ...linkStyle, color: '#2563eb' }}>
                {link.label}
              </a>
            ) : (
              <Link key={link.href} href={link.href} style={linkStyle}>
                {link.label}
              </Link>
            )
          )}
        </nav>
      </main>
    </>
  );
}
