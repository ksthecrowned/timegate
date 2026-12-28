/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    domains: [],
  },
  async redirects() {
    return [
      { source: '/dashboard', destination: '/', permanent: true },
      { source: '/dashboard/:path*', destination: '/:path*', permanent: true },
      { source: '/timegate', destination: '/', permanent: true },
      { source: '/timegate/:path*', destination: '/:path*', permanent: true },
      { source: '/manager/team', destination: '/', permanent: false },
      { source: '/manager/control', destination: '/', permanent: false },
      { source: '/timesheets', destination: '/attendance/days', permanent: false },
      { source: '/anomalies', destination: '/manager/inbox', permanent: false },
      { source: '/shift-locations', destination: '/branches', permanent: false },
      { source: '/shift-locations/:path*', destination: '/branches', permanent: false },
    ]
  },
}

module.exports = nextConfig
