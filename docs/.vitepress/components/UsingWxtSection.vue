<script lang="ts" setup>
import { computed } from 'vue';

import _extensionEntries from '../../assets/extension-showcase.yml';
import useListExtensionDetails from '../composables/useListExtensionDetails';

interface StoreLink {
  label: string;
  url: string;
}

interface ListedExtension {
  id: string;
  name: string;
  iconUrl: string;
  shortDescription: string;
  users: number;
  rating: number | undefined;
  stores: StoreLink[];
}

const extensionEntries = _extensionEntries as Array<{
  chromeId?: string;
  firefoxSlug?: string;
  edgeId?: string;
}>;

const chromeIds = extensionEntries.flatMap((e) =>
  e.chromeId ? [e.chromeId] : [],
);
const firefoxSlugs = [
  ...new Set(
    extensionEntries.flatMap((e) => (e.firefoxSlug ? [e.firefoxSlug] : [])),
  ),
];
const edgeIds = extensionEntries.flatMap((e) => (e.edgeId ? [e.edgeId] : []));

const { data, isLoading } = useListExtensionDetails(
  chromeIds,
  firefoxSlugs,
  edgeIds,
);

function addUtmSource(storeUrl: string): string {
  const url = new URL(storeUrl);
  url.searchParams.set('utm_source', 'wxt.dev');
  return url.href;
}

const sortedExtensions = computed((): ListedExtension[] => {
  const results: ListedExtension[] = [];

  if (data.value) {
    const chromeById = new Map(
      (data.value.chrome ?? []).filter(Boolean).map((e) => [e.id, e]),
    );
    const firefoxBySlug = new Map(
      (data.value.firefox ?? []).filter(Boolean).map((e) => [e.id, e]),
    );
    const edgeById = new Map(
      (data.value.edge ?? []).filter(Boolean).map((e) => [e.id, e]),
    );

    for (const entry of extensionEntries) {
      const chrome = chromeById.get(entry.chromeId ?? '');
      const firefox = firefoxBySlug.get(entry.firefoxSlug ?? '');
      const edge = edgeById.get(entry.edgeId ?? '');
      const availableStores = [
        { label: 'Chrome', extension: chrome },
        { label: 'Firefox', extension: firefox },
        { label: 'Edge', extension: edge },
      ].flatMap(({ label, extension }) =>
        extension ? [{ label, extension }] : [],
      );

      if (availableStores.length) {
        const { name, iconUrl, shortDescription } =
          availableStores[0].extension;
        const id =
          entry.chromeId ??
          (entry.firefoxSlug
            ? `firefox:${entry.firefoxSlug}`
            : `edge:${entry.edgeId}`);
        const users = availableStores.reduce(
          (total, { extension }) => total + extension.users,
          0,
        );
        const rating = availableStores.find(({ extension }) => extension.rating)
          ?.extension.rating;
        const stores = availableStores.map(({ label, extension }) => ({
          label,
          url: addUtmSource(extension.storeUrl),
        }));

        results.push({
          id,
          name,
          iconUrl,
          shortDescription,
          users,
          rating,
          stores,
        });
      }
    }
  }

  const score = (e: ListedExtension) => ((e.rating ?? 5) / 5) * e.users;
  return results.sort((a, b) => score(b) - score(a));
});

function formatUsers(n: number): string {
  return `${n.toLocaleString()} users`;
}

function formatStars(r: number): string {
  const rounded = Math.round(r * 10) / 10;
  return `${rounded} stars`;
}
</script>

<template>
  <p v-if="isLoading" style="text-align: center; opacity: 50%">Loading...</p>
  <p
    v-else-if="!sortedExtensions.length"
    style="text-align: center; opacity: 50%"
  >
    Failed to load extension details.
  </p>
  <ul v-else class="extension-grid">
    <li v-for="extension of sortedExtensions" :key="extension.id">
      <img
        :src="extension.iconUrl"
        :alt="`${extension.name} icon`"
        referrerpolicy="no-referrer"
      />
      <div class="card-content">
        <a
          :href="extension.stores[0]?.url ?? '#'"
          target="_blank"
          :title="extension.name"
          class="extension-name"
          >{{ extension.name }}</a
        >
        <p class="description" :title="extension.shortDescription">
          {{ extension.shortDescription }}
        </p>
        <div v-if="extension.stores.length" class="store-stats">
          <p class="store-stats-info">
            <span>{{ formatUsers(extension.users) }}</span>
            <template v-if="extension.rating">
              <span class="store-stats-sep" aria-hidden="true">,</span>
              <span>{{ formatStars(extension.rating) }}</span>
            </template>
          </p>
          <p class="store-stats-sep" aria-hidden="true">&middot;</p>
          <p class="store-links">
            <template v-for="(store, i) of extension.stores" :key="store.label">
              <a
                :href="store.url"
                target="_blank"
                class="store-link"
                :title="store.label"
                >{{ store.label }}</a
              >
              <span
                v-if="i < extension.stores.length - 1"
                class="store-stats-sep"
                aria-hidden="true"
                >,&nbsp;</span
              >
            </template>
          </p>
        </div>
      </div>
    </li>
  </ul>
  <p class="centered pr">
    <a
      href="https://github.com/wxt-dev/wxt/edit/main/docs/assets/extension-showcase.yml"
      target="_blank"
      >Open a PR</a
    >
    to add your extension to the list!
  </p>
</template>

<style scoped>
.extension-grid > li > img {
  width: 116px;
  height: 116px;
  padding: 16px;
  border-radius: 8px;
  background-color: var(--vp-c-default-soft);
}

.extension-grid {
  display: grid;
  grid-template-columns: repeat(1, 1fr);
  align-items: stretch;
  gap: 16px;
  list-style: none;
  margin: 16px 0;
  padding: 0;
}
@media (min-width: 960px) {
  .extension-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.extension-grid > li {
  margin: 0 !important;
  padding: 24px;
  display: flex;
  background-color: var(--wxt-c-bg-panel);
  border: 1px solid var(--wxt-c-card-border);
  border-radius: 12px;
  flex: 1;
  gap: 24px;
  align-items: stretch;
}

.centered {
  text-align: center;
}

.extension-grid > li .description {
  padding: 0;
  margin: 0;
}

.extension-grid > li .card-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 0;
}

.store-stats {
  margin-top: auto;
  padding-top: 6px;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  column-gap: 6px;
  row-gap: 4px;
  text-align: right;
  font-size: 12px;
  line-height: 1.45;
  opacity: 0.72;
  color: var(--vp-c-text-2);
}

.store-stats-info {
  display: inline;
  margin: 0;
}

.store-stats-sep {
  opacity: 0.45;
  user-select: none;
  margin: 0;
}

.store-links {
  display: inline;
  margin: 0;
}

.store-link {
  text-decoration: none;
  color: inherit;
  cursor: pointer;
}

.store-link:hover {
  color: var(--vp-c-text-1);
  text-decoration: underline;
}

.extension-grid > li .extension-name {
  display: -webkit-box;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
  padding: 0;
  margin: 0;
  text-decoration: none;
  font-size: large;
}

.extension-grid > li .extension-name:hover {
  text-decoration: underline;
}

.extension-grid > li .description {
  opacity: 90%;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-bottom: 0 !important;
}

.pr {
  opacity: 70%;
}
</style>
