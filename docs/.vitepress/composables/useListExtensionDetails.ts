import { ref } from 'vue';

export interface Extension {
  id: string;
  name: string;
  iconUrl: string;
  shortDescription: string;
  storeUrl: string;
  rating: number | undefined;
  users: number;
}

export interface ExtensionResults {
  chrome: Extension[];
  firefox: Extension[];
  edge: Extension[];
}

const operationName = 'WxtDocsUsedBy';
const query = `query ${operationName}($chromeIds: [String!]!, $firefoxIds: [String!]!, $edgeIds: [String!]!) {
  chromeExtensions(ids: $chromeIds) {
    id
    ...ExtensionData
  }
  firefoxAddons(ids: $firefoxIds) {
    id: slug
    ...ExtensionData
  }
  edgeAddons(ids: $edgeIds) {
    id
    ...ExtensionData
  }
}

fragment ExtensionData on Extension {
  name
  iconUrl
  shortDescription
  storeUrl
  rating
  users
}`;

export default function (
  chromeIds: string[],
  firefoxSlugs: string[],
  edgeIds: string[],
) {
  const data = ref<ExtensionResults>({ chrome: [], firefox: [], edge: [] });
  const err = ref<unknown>();
  const isLoading = ref(true);
  const result = { data, err, isLoading };

  if (!chromeIds.length && !firefoxSlugs.length && !edgeIds.length) {
    isLoading.value = false;
    return result;
  }

  fetch('https://queue.wxt.dev/api', {
    method: 'POST',
    body: JSON.stringify({
      operationName,
      query,
      variables: { chromeIds, firefoxIds: firefoxSlugs, edgeIds },
    }),
    headers: {
      'Content-Type': 'application/json',
    },
  })
    .then(async (res) => {
      const { data: responseData } = await res.json();
      data.value = {
        chrome: responseData.chromeExtensions ?? [],
        firefox: responseData.firefoxAddons ?? [],
        edge: responseData.edgeAddons ?? [],
      };
    })
    .catch((error) => {
      console.error(error);
      err.value = error;
    })
    .finally(() => {
      isLoading.value = false;
    });

  return result;
}
