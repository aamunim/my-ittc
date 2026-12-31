<?php

namespace App\Support;

use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Traits\Localizable;

/** The links and files staff put on the site: which of them no longer open. */
class LinkCheck
{
    use Localizable;

    private const KEY = 'links_checked';

    public function __construct(private Site $site) {}

    /** What was found last: at, count, broken => [[link, why, where, address of its form]]. */
    public function last(): ?array
    {
        return json_decode($this->site->raw(self::KEY) ?? '', true);
    }

    /** Looks at as many as it can in the time given; of the rest what was known before stays. */
    public function run(int $seconds): array
    {
        // Kept in English for all staff; the page shows the reasons in its own language.
        return $this->withLocale('en', fn () => $this->look($seconds));
    }

    private function look(int $seconds): array
    {
        $until = microtime(true) + $seconds;
        $links = $this->links();
        $before = collect($this->last()['broken'] ?? [])->keyBy(0);
        $broken = $seen = [];
        $reached = false;
        foreach ($links as $link => [$ask]) {
            if ($ask === null) {
                $seen[$link] = true;
                $path = explode('/storage/', $link, 2)[1] ?? $link;
                if (! Storage::disk('public')->exists($path)) {
                    $broken[$link] = __('The file is not on the server');
                }
            }
        }
        $web = array_filter($links, fn ($l) => $l[0] !== null);
        // In another order each day, so that all have their turn. Of this site's own pages two at a time:
        // each takes one of the few processes the hosting allows, which visitors need.
        [$own, $others] = collect(array_keys($web))->shuffle()->partition(fn ($link) => str_starts_with($web[$link][0].'/', rtrim((string) config('app.url'), '/').'/'));
        foreach ($others->chunk(10)->concat($own->chunk(2)) as $some) {
            if (microtime(true) > $until) {
                break;
            }
            $asked = $some->mapWithKeys(fn ($link) => [$link => $web[$link][0]])->all();
            $answers = $this->ask('head', $asked);
            // Some sites answer wrongly to a short question: asked again in full.
            $answers = array_replace($answers, $this->ask('get', array_intersect_key($asked, array_filter($answers, fn ($a) => $a instanceof Response && $a->clientError()))));
            foreach ($answers as $link => $answer) {
                $reached = $reached || $answer instanceof Response;
                $seen[$link] = true;
                if ($why = $this->why($answer, str_contains($asked[$link], 'youtube.com/oembed'))) {
                    $broken[$link] = $why;
                }
            }
        }
        // When nothing answers it is this server that is cut off, not the links that are broken.
        $trust = $reached || ! $web;
        $result = ['at' => now()->toIso8601String(), 'count' => count($links), 'broken' => []];
        foreach ($links as $link => [$ask, $where, $url]) {
            $why = $ask !== null && (! $trust || ! isset($seen[$link])) ? ($before[$link][1] ?? null) : ($broken[$link] ?? null);
            if ($why) {
                $result['broken'][] = [$link, $why, $where, $url];
            }
        }
        $this->site->save(self::KEY, json_encode($result, JSON_UNESCAPED_UNICODE));

        return $result;
    }

    private function ask(string $how, array $links): array
    {
        if (! $links) {
            return [];
        }
        $keys = array_keys($links);
        $answers = Http::pool(fn (Pool $pool) => array_map(fn ($i) => $pool->as((string) $i)->timeout(8)->connectTimeout(5)
            ->withUserAgent('Mozilla/5.0 (compatible; linkcheck bot)')->withOptions(['stream' => $how === 'get'])->$how($links[$keys[$i]]), array_keys($keys)));

        return collect($answers)->mapWithKeys(fn ($answer, $i) => [$keys[$i] => $answer])->all();
    }

    /** Only what is surely gone: a site that is slow or keeps robots out is not broken. */
    private function why(mixed $answer, bool $video): ?string
    {
        if (! $answer instanceof Response) {
            return str_contains((string) $answer?->getMessage(), 'Could not resolve host') ? __('There is no site of this name') : null;
        }

        return match (true) {
            $video && in_array($answer->status(), [400, 404]) => __('The video is gone'),
            $video && in_array($answer->status(), [401, 403]) => __('The video is Private, or not allowed on other sites'),
            ! $video && in_array($answer->status(), [404, 410]) => __('The page is gone'),
            default => null,
        };
    }

    /** link => [the address to ask, or null for a file here; where it is; the address of its form] */
    private function links(): array
    {
        $links = [];
        $home = rtrim((string) config('app.url'), '/');
        $see = function (?string $link, string $where, string $url) use (&$links, $home) {
            $link = html_entity_decode(trim((string) $link), ENT_QUOTES | ENT_HTML5);
            $link = preg_replace('~^(site:)?/(?!/)~', "$home/", $link);
            if (! preg_match('~^https?://[^/\s]+\.?[^/\s]*~', $link) || isset($links[$link])) {
                return;
            }
            $video = Video::id($link);
            $links[$link] = [match (true) {
                str_starts_with($link, "$home/storage/") => null,
                $video !== null => 'https://www.youtube.com/oembed?format=json&url='.rawurlencode("https://www.youtube.com/watch?v=$video"),
                default => strtok($link, '#'),
            }, $where, $url];
        };
        foreach (Panel::kinds() as $kind) {
            $spec = Panel::spec($kind);
            foreach (Panel::query($kind)->lazyById(200) as $r) {
                [$where, $url] = [$spec['one'].': '.$r->t($spec['title']), route('staff.records.edit', [$kind, $r->id])];
                $see($r->link, $where, $url);
                $see($r->url, $where, $url);
                foreach ([1, 2, 3] as $n) {
                    $see($r->{"button_{$n}_url"}, $where, $url);
                }
                foreach (array_filter([$r->image, $r->image_small, $r->photo, $r->file]) as $path) {
                    $see("$home/storage/$path", $where, $url);
                }
                foreach (Rows::read($r->cards) as $card) {
                    $see($card['url'] ?? null, $where, $url);
                    $see(isset($card['image']) ? "$home/storage/{$card['image']}" : null, $where, $url);
                }
                preg_match_all('~(?:href|src)="([^"]+)"~', $r->body.' '.$r->body_en, $found);
                foreach ($found[1] as $link) {
                    $see($link, $where, $url);
                }
            }
        }
        $groups = ['settings' => collect(config('site.settings'))->collapse()->all()];
        foreach (config('site.home') as $section => $fields) {
            $groups["section-$section"] = $fields;
        }
        foreach ($groups as $subject => $fields) {
            [$where, $url] = [$subject === 'settings' ? __('Site settings') : __('Home page: :the', ['the' => $this->site->part(substr($subject, 8))]), $subject === 'settings' ? route('staff.settings') : route('staff.section', substr($subject, 8))];
            foreach ($fields as $key => [$label, $type]) {
                $value = $this->site->own($key);
                if (in_array($type, ['url', 'place'])) {
                    $see($value, "$where, $label", $url);
                } elseif ($type === 'image' && $value) {
                    $see("$home/storage/$value", "$where, $label", $url);
                } elseif ($type === 'rows') {
                    foreach (Rows::read($value) as $row) {
                        $see($row['url'] ?? null, "$where, $label", $url);
                    }
                }
            }
        }

        return $links;
    }
}
