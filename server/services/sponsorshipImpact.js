import { OpsMission } from '../models/OpsMission.js'
import { Registration } from '../models/Registration.js'
import { SponsorshipDossier } from '../models/SponsorshipDossier.js'
import { loadSponsorshipSettings, toSponsorshipSettings } from '../models/SponsorshipSettings.js'
import { Story } from '../models/Story.js'

const FOUNDED = new Date('2019-09-01T00:00:00.000Z')

export const yearsOfEngagement = (now = new Date()) => {
  const years = now.getFullYear() - FOUNDED.getFullYear()
  const anniversaryPassed =
    now.getMonth() > FOUNDED.getMonth() || (now.getMonth() === FOUNDED.getMonth() && now.getDate() >= FOUNDED.getDate())
  return Math.max(1, anniversaryPassed ? years : years - 1)
}

/** Build public impact figures from verified platform data + admin-approved overrides. */
export const buildImpact = async () => {
  const settings = await loadSponsorshipSettings()
  const [missionsPublished, activitiesPublished, missionsCompletedOps, dossiersPublished, activeMembers] = await Promise.all([
    Story.countDocuments({ published: true, kind: 'mission' }),
    Story.countDocuments({ published: true, kind: 'activity' }),
    OpsMission.countDocuments({ status: 'completed' }),
    SponsorshipDossier.countDocuments({ status: 'published' }),
    settings.showActiveMembers
      ? Number.isFinite(settings.activeMembersOverride)
        ? settings.activeMembersOverride
        : Registration.countDocuments({ status: 'active' })
      : Promise.resolve(null),
  ])

  const metrics = [
    {
      id: 'missions',
      value: Math.max(missionsPublished, missionsCompletedOps),
      source: 'platform',
    },
    {
      id: 'activities',
      value: activitiesPublished,
      source: 'platform',
    },
    {
      id: 'years',
      value: yearsOfEngagement(),
      source: 'platform',
    },
    {
      id: 'editions',
      value: dossiersPublished,
      source: 'platform',
    },
  ]

  if (Number.isFinite(settings.peopleSupported) && settings.peopleSupported > 0) {
    metrics.push({ id: 'people', value: settings.peopleSupported, source: 'admin' })
  }
  if (settings.showActiveMembers && Number.isFinite(activeMembers) && activeMembers >= 0) {
    metrics.push({ id: 'members', value: activeMembers, source: settings.activeMembersOverride != null ? 'admin' : 'platform' })
  }

  return {
    settings: toSponsorshipSettings(settings),
    metrics: metrics.filter((item) => Number.isFinite(item.value) && item.value >= 0),
  }
}
