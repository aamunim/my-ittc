<?php

namespace App\Support;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Pool;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

/** Titles of YouTube videos, from what it shows without a key: a playlist's feed has 15 videos at most. */
class YouTube
{
    /** The playlist a link points to, or null. */
    public static function playlist(?string $url): ?string
    {
        return preg_match('~^https://(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)/[^#]*[?&]list=([\w-]{10,80})(?![\w-])~', trim((string) $url), $m) ? $m[1] : null;
    }

    /** @return array<string, string> The playlist's videos: id => title. */
    public static function inPlaylist(string $playlist): array
    {
        try {
            $answer = Http::timeout(15)->connectTimeout(8)->get('https://www.youtube.com/feeds/videos.xml', ['playlist_id' => $playlist]);
        } catch (ConnectionException) {
            throw new RuntimeException(__('YouTube cannot be reached. Try again in a little while.'));
        }
        $feed = $answer->ok() ? @simplexml_load_string($answer->body(), options: LIBXML_NONET) : false;
        if ($feed === false) {
            throw new RuntimeException($answer->notFound() || $answer->badRequest()
                ? __('The playlist was not found. See whether it is Public on YouTube.')
                : __('YouTube does not give the list now. Try again in a little while.'));
        }
        $videos = [];
        foreach ($feed->entry as $entry) {
            $id = (string) $entry->children('http://www.youtube.com/xml/schemas/2015')->videoId;
            if (preg_match('/^[\w-]{11}$/', $id)) {
                $videos[$id] = self::title((string) $entry->title);
            }
        }

        return $videos;
    }

    /**
     * @param  list<string>  $ids
     * @return array<string, string> id => title, without those that are private or gone.
     */
    public static function videos(array $ids): array
    {
        $answers = Http::pool(fn (Pool $pool) => array_map(fn ($id) => $pool->as($id)->timeout(15)->connectTimeout(8)
            ->get('https://www.youtube.com/oembed', ['format' => 'json', 'url' => "https://www.youtube.com/watch?v=$id"]), $ids));
        $reached = array_filter($answers, fn ($answer) => $answer instanceof Response);
        if (! $reached) {
            throw new RuntimeException(__('YouTube cannot be reached. Try again in a little while.'));
        }

        return array_map(fn ($answer) => self::title((string) $answer->json('title')), array_filter($reached, fn ($answer) => $answer->ok()));
    }

    private static function title(string $title): string
    {
        return mb_substr(trim($title), 0, 200);
    }
}
