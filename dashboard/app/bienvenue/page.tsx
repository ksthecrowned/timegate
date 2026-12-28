import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import BrandLogo from '@/components/brand/BrandLogo'
import Drawing from '@/components/landing/Drawing'
import LostHours from '@/components/landing/LostHours'
import Morning from '@/components/landing/Morning'
import styles from '@/components/landing/landing.module.css'
import Features from '@/components/landing/Features'
import Icon from '@/components/landing/icons'
import PageMotion from '@/components/landing/PageMotion'
import SiteHeader from '@/components/landing/SiteHeader'
import { MOTIFS, PORTE, PORTRAITS, VISITE } from '@/components/landing/scenes'

/** Bandeau de l’offre de lancement, sous les tarifs. À passer à `false` une fois les deux places prises. */
const LAUNCH_OFFER = true

const whatsapp = (message: string) => `https://wa.me/242065152374?text=${encodeURIComponent(message)}`
const DEMO = whatsapp('Bonjour, je souhaite une démonstration de TimeGate.')

const description =
  'Le pointage par le visage, sur une simple tablette. Retards, heures, congés et planning au même endroit, pour un site ou pour vingt.'

export const metadata: Metadata = {
  title: 'TimeGate : qui est vraiment là ce matin ?',
  description,
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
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

/** Prix et limites : `docs/metier/grille-tarifaire.md`. */
const PLANS = [
  {
    name: 'Essentiel',
    size: 'Jusqu’à 20 employés, un site',
    price: '15 000',
    items: ['Une borne, sur votre tablette Android', 'Heures, planning et congés', 'Application pour les employés'],
    setup: 'Vous installez vous-même, sans frais.',
  },
  {
    name: 'Pro',
    main: true,
    size: 'Jusqu’à 100 employés, un site',
    price: '50 000',
    items: ['Tout Essentiel', 'Assistant IA', 'Jusqu’à 4 sites, 15 000 FCFA par mois et par site en plus'],
    setup: 'Installation et formation : 50 000 FCFA avec votre tablette, 110 000 FCFA avec la nôtre.',
  },
  {
    name: 'Entreprise',
    from: true,
    size: 'Plus de 100 employés, trois sites compris',
    price: '220 000',
    items: ['Tout Pro', 'Autant de sites que nécessaire', 'Aide par téléphone'],
    setup: 'Installation sur devis, selon vos sites.',
  },
]

const QUESTIONS = [
  {
    q: 'TimeGate fonctionne-t-il dans mon pays ?',
    a: 'Oui. Il suffit d’une tablette et d’une connexion. Vous réglez le fuseau horaire de chaque site, vos jours fériés et vos règles de congé.',
  },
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
    q: 'Quel matériel faut-il ?',
    a: 'Une tablette Android et une prise, à l’entrée. Vous utilisez la vôtre ou nous vous en fournissons une.',
  },
]

export default function WelcomePage() {
  return (
    <div className={styles.page} id="accueil">
      <svg width="0" height="0" className={styles.motifs} aria-hidden>
        <defs dangerouslySetInnerHTML={{ __html: MOTIFS }} />
      </svg>

      <PageMotion pageId="accueil" />
      <SiteHeader demo={DEMO} />

      <main>
        <section className={styles.hero}>
          <div className={styles.heroText}>
            <h1>Qui est vraiment là ce matin ?</h1>
            <p>
              Vos employés pointent d’un regard, sur une tablette posée à l’entrée. Retards, heures, congés,
              planning : tout se met à jour, et vous le voyez d’où que vous soyez.
            </p>
            <div className={styles.actions}>
              <a href={DEMO} className={styles.primary}>
                Demander une démonstration
              </a>
              <a href="#tarifs" className={styles.secondary}>
                Voir les tarifs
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
          <h2 data-reveal>Regardez. Clignez. Bonne journée.</h2>
          <ol>
            {GESTURE.map((step, i) => (
              <li key={step.title} data-reveal style={{ '--d': i * 2 } as React.CSSProperties}>
                <Drawing content={PORTRAITS[i]} viewBox="0 0 100 100" className={styles.portrait} />
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <div className={styles.rescue}>
            <p data-reveal>
              <Icon name="pin" className={styles.icon} />
              <span>
                <strong>Mauvaise lumière ?</strong> Un code PIN ou un QR code font aussi l’affaire.
              </span>
            </p>
            <p data-reveal>
              <Icon name="horsLigne" className={styles.icon} />
              <span>
                <strong>Plus d’internet ?</strong> La tablette garde le passage et l’envoie au retour du réseau.
              </span>
            </p>
          </div>
        </section>

        <LostHours />

        <section className={styles.know}>
          <div className={styles.knowText}>
            <h2 data-reveal>À 8 h 01, vous savez.</h2>
            <ul>
              <li>
                <Icon name="matin" className={styles.icon} />
                <span><strong>Le matin,</strong> qui est là, qui arrive, qui manque.</span>
              </li>
              <li>
                <Icon name="soir" className={styles.icon} />
                <span><strong>Le soir,</strong> les heures de chacun, déjà calculées.</span>
              </li>
              <li>
                <Icon name="export" className={styles.icon} />
                <span><strong>En fin de mois,</strong> le registre en PDF ou en CSV.</span>
              </li>
            </ul>
          </div>
          <figure data-reveal>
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

        <Features />

        <section className={styles.pocket}>
          <div className={styles.phones} data-reveal>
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
            <h2 data-reveal>Et eux, dans leur poche.</h2>
            <p>
              L’application de vos employés : leurs heures, leur planning, leurs congés à demander sans papier.
              Chacun suit son propre compte, et la fin du mois se passe sans discussion.
            </p>
          </div>
        </section>

        <section className={styles.pricing} id="tarifs">
          <h2 data-reveal>Un prix par mois, application comprise.</h2>
          <div className={styles.plans} data-reveal>
            {PLANS.map((plan) => (
              <article key={plan.name} data-main={plan.main || undefined}>
                <h3>{plan.name}</h3>
                <p className={styles.size}>{plan.size}</p>
                <p className={styles.price}>
                  {plan.from ? <span>À partir de</span> : null}
                  <strong>{plan.price}</strong> FCFA par mois
                </p>
                <ul>
                  {plan.items.map((item) => (
                    <li key={item}>
                      <Icon name="coche" className={styles.check} />
                      {item}
                    </li>
                  ))}
                </ul>
                <p className={styles.setup}>{plan.setup}</p>
              </article>
            ))}
          </div>
          {LAUNCH_OFFER ? (
            <aside className={styles.launch} data-reveal>
              <p>
                <strong>Offre de lancement.</strong> Pour nos deux premières entreprises à Brazzaville : 30 jours
                avec une tablette prêtée et installée. 25 000 FCFA si vous êtes convaincu, rien sinon.
              </p>
              <a href={whatsapp('Bonjour, l’offre de lancement de TimeGate m’intéresse.')}>En profiter</a>
            </aside>
          ) : null}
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
            <h2>On vous montre ?</h2>
            <p>
              En vidéo, où que vous soyez, ou dans vos bureaux quand nous pouvons nous déplacer. Vous essayez
              vous-même, vous posez vos questions, puis vous décidez.
            </p>
            <a href={DEMO} className={styles.primary}>
              <Icon name="message" className={styles.check} /> Écrire sur WhatsApp
            </a>
            <address>
              <span>Styve Maba</span>
              <a href="tel:+242065152374">
                <Icon name="telephone" className={styles.check} /> +242 06 515 23 74
              </a>
              <a href="mailto:kaiserstyve2@gmail.com">
                <Icon name="courriel" className={styles.check} /> kaiserstyve2@gmail.com
              </a>
            </address>
          </div>
          <Drawing content={VISITE} viewBox="-16 -56 38 58" className={styles.visitor} reveal />
        </section>
      </main>

      <footer className={styles.footer}>
        <BrandLogo variant="full" tone="on-dark" className={styles.logo} />
        <span>Le pointage de confiance</span>
        <Link href="/privacy">Confidentialité</Link>
        <Link href="/login">Se connecter</Link>
      </footer>
    </div>
  )
}
