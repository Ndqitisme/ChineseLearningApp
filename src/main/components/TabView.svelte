<script lang="ts">
  import { tick } from 'svelte';
  import About from '../pages/About.svelte';
  import Build from '../pages/Build.svelte';
  import Home from '../pages/Home.svelte';
  import Notebook from '../pages/Notebook.svelte';
  import Practice from '../pages/Practice.svelte';
  import Quiz from '../pages/Quiz.svelte';
  import Review from '../pages/Review.svelte';
  import Search from '../pages/Search.svelte';
  import Settings from '../pages/Settings.svelte';
  import Sprint from '../pages/Sprint.svelte';
  import Support from '../pages/Support.svelte';
  import Tones from '../pages/Tones.svelte';
  import TopicPage from '../pages/Topic.svelte';
  import Topics from '../pages/Topics.svelte';
  import WordPage from '../pages/Word.svelte';
  import Write from '../pages/Write.svelte';
  import { parsePath } from '../routes.ts';
  import { setPage, workspace, type Tab } from '../workspace.svelte.ts';

  /** `front`: on screen. A tab behind another keeps its page, hidden and out of reach of Tab and the keyboard. */
  let { tab, at, column, front }: { tab: Tab; at: number; column: number; front: boolean } = $props();

  let box = $state<HTMLElement>();
  const keys = $derived(front && workspace.tab === tab);
  // svelte-ignore state_referenced_locally (a view keeps its tab for life: the list is keyed by it)
  setPage({ tab, get keys() { return keys; } });
  $effect(() => { tab.box = box; return () => { tab.box = undefined; }; });

  // The scroll box outlives its pages: back to the top before a new page mounts, so a page that scrolls itself
  // (Settings to a section) still wins; a page come back to gets its old place once it has its height.
  $effect.pre(() => {
    void tab.visit;
    if (box) box.scrollTop = 0;
  });
  $effect(() => {
    void tab.visit;
    const top = tab.scroll;
    if (top) tick().then(() => { if (box) box.scrollTop = top; });
  });
  // Read once per visit: the search box renames the address as it is typed, and that must not build the page again.
  const route = $derived.by(() => { void tab.visit; return parsePath(pathOnVisit()); });
  let lastVisit = -1, lastPath = '';
  function pathOnVisit() {
    if (tab.visit !== lastVisit) { lastVisit = tab.visit; lastPath = tab.path; }
    return lastPath;
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions (only notes which pane is in use) -->
<div
  class="content"
  id="panel-{tab.id}"
  role="tabpanel"
  tabindex="-1"
  aria-labelledby="tab-{tab.id}"
  bind:this={box}
  hidden={!front}
  inert={!front}
  data-pane={at}
  style:grid-column={column}
  data-morph
  onpointerdowncapture={() => workspace.focusPane(at)}
  onfocusincapture={() => workspace.focusPane(at)}
>
  {#key tab.visit}
    <div class="enter">
      {#if route.name === 'topics'}<Topics />
      {:else if route.name === 'topic' || route.name === 'hsk'}<TopicPage kind={route.name} id={route.params[0]} />
      {:else if route.name === 'word'}<WordPage id={route.params[0]} />
      {:else if route.name === 'practice'}<Practice />
      {:else if route.name === 'quiz'}<Quiz params={route.params} />
      {:else if route.name === 'review'}<Review />
      {:else if route.name === 'write'}<Write params={route.params} />
      {:else if route.name === 'build'}<Build params={route.params} />
      {:else if route.name === 'tones'}<Tones params={route.params} />
      {:else if route.name === 'sprint'}<Sprint params={route.params} />
      {:else if route.name === 'search'}<Search query={route.params[0] ?? ''} />
      {:else if route.name === 'notebook'}<Notebook />
      {:else if route.name === 'settings'}<Settings section={route.params[0]} />
      {:else if route.name === 'about'}<About />
      {:else if route.name === 'support'}<Support />
      {:else}<Home />{/if}
    </div>
  {/key}
</div>

<style>
  /* One pixel in from the pane's edge, so its outline is never painted over; the corners follow. */
  .content { grid-row: 2; min-width: 0; margin: 0 1px 1px; border-radius: 0 0 calc(var(--radius) - 1px) calc(var(--radius) - 1px); outline: none; }
  .content[hidden] { display: none; }
</style>
