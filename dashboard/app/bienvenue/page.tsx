import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import BrandLogo from '@/components/brand/BrandLogo'
import Drawing from '@/components/landing/Drawing'
import LostHours from '@/components/landing/LostHours'
import Morning from '@/components/landing/Morning'
import styles from '@/components/landing/landing.module.css'
import { MOTIFS, PORTE, PORTRAITS, VISITE } from '@/components/landing/scenes'

const WHATSAPP = `https://wa.me/242065152374?text=${encodeURIComponent(
  'Bonjour, je souhaite essayer TimeGate dans mon entreprise.',
)}`

const description =
  'Le pointage par le visage, sur une simple tablette. Vous savez chaque matin qui est là. 30 jours d’essai à Brazzaville.'

export const metadata: Metadata = {
  title: 'TimeGate : qui est vraiment là ce matin ?',
  description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'fr_CG',
    url: '/',
    siteName: 'TimeGate',
    title: 'Qui est vraiment là ce matin ?',
    description,
    images: [{ url: '/images/accueil/apercu.jpg', width: 1200, height: 630, alt: 'TimeGate' }],
  },
  twitter: { card: 'summary_large_image' },
}

const GESTURE = [
  { title: 'Un regard', text: 'Amina s’arrête devant la tablette, à l’entrée.' },
  { title: 'Un battement', text: 'Elle ferme les yeux, puis les rouvre.' },
  { title: 'C’est noté', text: 'TimeGate l’a reconnue. Arrivée : 7 h 52.' },
]

const QUESTIONS = [
  {
    q: 'Et s’il n’y a plus d’internet ?',
    a: 'La tablette garde les passages par visage et par badge, puis les envoie au retour du réseau. Le code PIN et le QR code, eux, ont besoin de la connexion.',
  },
  {
    q: 'Et si un employé ne veut pas donner son visage ?',
    a: 'Il pointe avec un code PIN, un QR code ou un badge. Chaque employé est informé avant d’être enregistré, et ce choix ne change rien à son travail.',
  },
  {
    q: 'Que deviennent les photos ?',
    a: 'Celles prises à la tablette sont effacées après 30 jours, une durée que vous pouvez changer. La photo d’inscription reste avec la fiche de l’employé. Chaque entreprise ne voit que ses propres données.',
  },
  {
    q: 'Faut-il un smartphone pour pointer ?',
    a: 'Non. Tout se passe sur la tablette, à l’entrée. L’application est un plus pour ceux qui veulent suivre leurs heures ou demander un congé.',
  },
  {
    q: 'Combien ça coûte après l’essai ?',
    a: '50 000 FCFA par mois, jusqu’à 100 employés, application comprise. Les frais d’installation dépendent du matériel et vous sont annoncés avant de commencer.',
  },
]

export default function WelcomePage() {
  return (
    <div className={styles.page}>
      <svg width="0" height="0" className={styles.motifs} aria-hidden>
        <defs dangerouslySetInnerHTML={{ __html: MOTIFS }} />
      </svg>

      <header className={styles.header}>
        <Link href="/" aria-label="TimeGate, accueil">
          <BrandLogo variant="full" tone="on-dark" className={styles.logo} priority />
        </Link>
        <nav aria-label="Navigation">
          <a href="#geste">Comment ça marche</a>
          <a href="#essai">L’essai</a>
          <a href="#questions">Questions</a>
          <Link href="/login" className={styles.login}>
            Se connecter
          </Link>
        </nav>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <h1>Qui est vraiment là ce matin ?</h1>
            <p>
              Vos employés pointent d’un regard, sur une tablette posée à l’entrée. Ni cahier, ni badge. Vous
              savez qui est là, d’où que vous soyez.
            </p>
            <div className={styles.actions}>
              <a href={WHATSAPP} className={styles.primary}>
                Essayer 30 jours
              </a>
              <a href="#geste" className={styles.secondary}>
                Voir comment ça marche
              </a>
            </div>
          </div>
          <Drawing
            content={PORTE}
            viewBox="2 112 100 88"
            className={styles.door}
            label="Le G de TimeGate en forme de porte : des employés y entrent, le dernier court"
          />
        </section>

        <Morning />

        <section className={styles.gesture} id="geste">
          <h2>Regardez. Clignez. Bonne journée.</h2>
          <ol>
            {GESTURE.map((step, i) => (
              <li key={step.title}>
                <Drawing content={PORTRAITS[i]} viewBox="0 0 100 100" className={styles.portrait} />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <div className={styles.rescue}>
            <p>
              <strong>Mauvaise lumière ?</strong> Un code PIN ou un QR code font aussi l’affaire.
            </p>
            <p>
              <strong>Plus d’internet ?</strong> La tablette garde le passage et l’envoie au retour du réseau.
            </p>
          </div>
        </section>

        <LostHours />

        <section className={styles.know}>
          <div className={styles.knowText}>
            <h2>À 8 h 01, vous savez.</h2>
            <ul>
              <li>
                <strong>Le matin,</strong> qui est là, qui arrive, qui manque.
              </li>
              <li>
                <strong>Le soir,</strong> les heures de chacun, déjà calculées.
              </li>
              <li>
                <strong>En fin de mois,</strong> le registre en PDF ou en CSV.
              </li>
            </ul>
          </div>
          <figure>
            <Image
              src="/images/accueil/equipe.webp"
              alt="Écran Équipe du jour : Grâce présente à 7 h 58, Junior en congé, Kevin arrivé avec 25 minutes de retard"
              width={1400}
              height={468}
              unoptimized
            />
            <p className={styles.ask}>Qui est en retard ?</p>
            <p className={styles.answer}>Kevin, de 25 minutes.</p>
            <figcaption>Votre écran et son assistant IA, avec des employés fictifs.</figcaption>
          </figure>
        </section>

        <section className={styles.pocket}>
          <div className={styles.phones}>
            {[
              ['app-planning', 'Le planning de la semaine', 375, 760],
              ['app-accueil', 'L’accueil : heure d’arrivée et heures de la semaine', 560, 1149],
              ['app-conge', 'Une demande de congé', 375, 760],
            ].map(([file, alt, width, height]) => (
              <Image
                key={file}
                src={`/images/accueil/${file}.webp`}
                alt={String(alt)}
                width={Number(width)}
                height={Number(height)}
                unoptimized
              />
            ))}
          </div>
          <div>
            <h2>Et eux, dans leur poche.</h2>
            <p>
              L’application de vos employés : leurs heures, leur planning, leurs congés à demander sans papier.
              Chacun suit son propre compte, et la fin du mois se passe sans discussion.
            </p>
          </div>
        </section>

        <section className={styles.offer} id="essai">
          <div>
            <h2>Trente jours pour vous faire un avis.</h2>
            <p>
              Nous apportons la tablette, nous installons tout, nous vous appelons chaque semaine. Vous ne payez
              qu’à la fin.
            </p>
            <p className={styles.then}>
              Pour continuer : <strong>50 000 FCFA par mois</strong>, jusqu’à 100 employés.
            </p>
          </div>
          <div className={styles.outcomes}>
            <div className={styles.yes}>
              <p>Convaincu ?</p>
              <strong>
                25 000 <small>FCFA</small>
              </strong>
            </div>
            <div className={styles.no}>
              <p>Pas convaincu ?</p>
              <strong>
                0 <small>FCFA</small>
              </strong>
              <p>Nous reprenons la tablette, sans rancune.</p>
            </div>
          </div>
        </section>

        <section className={styles.questions} id="questions">
          <h2>Ce qu’on nous demande souvent</h2>
          <div>
            {QUESTIONS.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.visit} id="contact">
          <div>
            <h2>On passe vous voir ?</h2>
            <p>
              Nous venons avec la tablette, vous essayez vous-même, dans vos bureaux. Nous cherchons nos deux
              premières entreprises à Brazzaville.
            </p>
            <a href={WHATSAPP} className={styles.primary}>
              Écrire sur WhatsApp
            </a>
            <address>
              <span>Styve Maba</span>
              <a href="tel:+242065152374">+242 06 515 23 74</a>
              <a href="mailto:kaiserstyve2@gmail.com">kaiserstyve2@gmail.com</a>
            </address>
          </div>
          <Drawing content={VISITE} viewBox="-16 -56 38 58" className={styles.visitor} />
        </section>
      </main>

      <footer className={styles.footer}>
        <BrandLogo variant="full" tone="on-dark" className={styles.logo} />
        <span>Brazzaville</span>
        <Link href="/privacy">Confidentialité</Link>
        <Link href="/login">Se connecter</Link>
      </footer>
    </div>
  )
}
