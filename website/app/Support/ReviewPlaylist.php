<?php

namespace App\Support;

use App\Models\Person;

/** Trainees' video reviews from YouTube, and the playlist that is looked at every day. */
class ReviewPlaylist
{
    public function __construct(private Site $site) {}

    /** @return array{id: string, url: string}|null */
    public function daily(): ?array
    {
        return $this->saved()['daily'] ?? null;
    }

    /** @param array{id: string, url: string}|null $playlist */
    public function setDaily(?array $playlist): void
    {
        $this->keep(['daily' => $playlist]);
    }

    /** Videos staff have been shown, added or not: the daily look never brings these. */
    public function markSeen(array $ids): void
    {
        $this->keep(['seen' => array_values(array_unique([...$this->saved()['seen'] ?? [], ...$ids]))]);
    }

    /** Without the videos that are among the reviews already. */
    public function missing(array $videos): array
    {
        $here = Person::where('kind', 'review')->whereNotNull('link')->pluck('link')->map(Video::id(...))->filter()->flip();

        return array_diff_key($videos, $here->all());
    }

    public function add(string $id, string $name, ?int $rating, bool $show): void
    {
        $bangla = preg_match('/\p{Bengali}/u', $name) === 1;
        Person::create([
            'kind' => 'review', 'name' => $bangla ? $name : '', 'name_en' => $bangla ? null : $name,
            'link' => "https://www.youtube.com/watch?v=$id", 'rating' => $rating, 'is_published' => $show,
        ]);
    }

    /** Adds what is new in the daily playlist, hidden until staff turn it on. Returns how many. */
    public function fetch(): int
    {
        if (! $daily = $this->daily()) {
            return 0;
        }
        $new = array_diff_key($this->missing(YouTube::inPlaylist($daily['id'])), array_flip($this->saved()['seen'] ?? []));
        foreach ($new as $id => $title) {
            $this->add($id, $title, null, false);
        }
        if ($new) {
            $this->markSeen(array_keys($new));
        }

        return count($new);
    }

    private function saved(): array
    {
        return json_decode($this->site->raw('review_playlist') ?? '[]', true) ?: [];
    }

    private function keep(array $values): void
    {
        $this->site->save('review_playlist', json_encode($values + $this->saved()));
    }
}
