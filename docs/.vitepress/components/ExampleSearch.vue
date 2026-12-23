<script lang="ts" setup>
import { computed, onMounted, ref, toRaw } from 'vue';
import type { Ref } from 'vue';

import type { ExamplesMetadata, KeySelectedObject } from '../utils/types';
import ExampleSearchFilterByItem from './ExampleSearchFilterByItem.vue';
import ExampleSearchResult from './ExampleSearchResult.vue';

defineProps<{
  tag?: string;
}>();

const exampleMetadata = ref<ExamplesMetadata>({
  allApis: [],
  allPackages: [],
  allPermissions: [],
  examples: [],
});
onMounted(async () => {
  const res = await fetch(
    'https://raw.githubusercontent.com/wxt-dev/examples/main/metadata.json',
  );
  exampleMetadata.value = await res.json();
});

const searchText = ref('');
const selectedApis = ref<KeySelectedObject>({});
const selectedPermissions = ref<KeySelectedObject>({});
const selectedPackages = ref<KeySelectedObject>({});

function useRequiredItems(selectedItems: Ref<KeySelectedObject>) {
  return computed(() =>
    Array.from(
      Object.entries(toRaw(selectedItems.value)).reduce(
        (set, [pkg, checked]) => {
          if (checked) set.add(pkg);
          return set;
        },
        new Set<string>(),
      ),
    ),
  );
}
const requiredApis = useRequiredItems(selectedApis);
const requiredPermissions = useRequiredItems(selectedPermissions);
const requiredPackages = useRequiredItems(selectedPackages);

function doesExampleMatchSelected(
  exampleItems: string[],
  requiredItems: Ref<string[]>,
) {
  const exampleItemsSet = new Set(exampleItems);
  return !requiredItems.value.find((item) => !exampleItemsSet.has(item));
}

const filteredExamples = computed(() => {
  const text = searchText.value.toLowerCase();
  return exampleMetadata.value?.examples.filter((example) => {
    const matchesText = example.searchText.toLowerCase().includes(text);
    const matchesApis = doesExampleMatchSelected(example.apis, requiredApis);
    const matchesPermissions = doesExampleMatchSelected(
      example.permissions,
      requiredPermissions,
    );
    const matchesPackages = doesExampleMatchSelected(
      example.packages,
      requiredPackages,
    );
    return [
      matchesText,
      matchesApis,
      matchesPermissions,
      matchesPackages,
    ].every(Boolean);
  });
});
</script>

<template>
  <div class="example-layout">
    <div class="search">
      <input v-model="searchText" placeholder="Search for an example..." />
    </div>

    <div class="filters">
      <ExampleSearchFilterByItem
        v-model="selectedApis"
        :items="exampleMetadata?.allApis"
        label="APIs"
      />
      <ExampleSearchFilterByItem
        v-model="selectedPermissions"
        :items="exampleMetadata?.allPermissions"
        label="Permissions"
      />
      <ExampleSearchFilterByItem
        v-model="selectedPackages"
        :items="exampleMetadata?.allPackages"
        label="Packages"
      />
    </div>

    <div class="results">
      <p v-if="!exampleMetadata">Loading examples...</p>
      <template v-else>
        <ul class="search-results">
          <ExampleSearchResult
            v-for="example of filteredExamples"
            :key="example.name"
            :example
          />
        </ul>
        <p v-if="!filteredExamples.length">No matching examples</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.example-layout {
  display: grid;
  grid-template-areas:
    'filters search'
    'filters results';
  gap: 16px;

  @media only screen and (min-width: 710px) {
    grid-template-columns: 256px 1fr;
    grid-template-rows: auto 1fr;
  }

  .search {
    grid-area: search;
    background: var(--wxt-c-bg-panel);
    padding: 20px;
    border-radius: 16px;

    input {
      font-size: 16px;
    }
  }

  .filters {
    grid-area: filters;
    display: flex;
    flex-direction: column;
    gap: 10px;

    @media only screen and (min-width: 710px) {
      border-radius: 16px;
    }
  }

  .results {
    grid-area: results;

    .search-results {
      display: grid;
      gap: 16px;

      @media only screen and (min-width: 800px) {
        grid-template-columns: repeat(2, 1fr);
      }

      @media only screen and (min-width: 1024px) {
        grid-template-columns: repeat(3, 1fr);
      }

      a {
        background-color: red;
      }
    }
  }
}
</style>
