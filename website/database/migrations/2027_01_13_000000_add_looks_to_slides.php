<?php

use App\Models\Album;
use App\Support\Site;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** A slide has its own words, buttons and look. Its title stays what it was: its name, and the line at the bottom. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->string('image_small')->nullable();
            $table->string('side', 10)->nullable();
            $table->unsignedTinyInteger('dark')->nullable();
            foreach (['heading', 'note'] as $text) {
                $table->text($text)->nullable();
                $table->text("{$text}_en")->nullable();
            }
            foreach ([1, 2, 3] as $n) {
                $table->string("button_$n", 200)->nullable();
                $table->string("button_{$n}_en", 200)->nullable();
                $table->string("button_{$n}_url", 500)->nullable();
                $table->string("button_{$n}_look", 10)->nullable();
            }
            foreach (['heading', 'note', 'buttons', 'title'] as $part) {
                $table->boolean("show_$part")->default(true);
            }
        });

        // Until now every slide had the words of the settings, and the admission news came before them all.
        // Where the Gold design is in use these become slides like the others, so that visitors see no change.
        $site = app(Site::class);
        if ($site->raw('design') !== 'ga') {
            return;
        }
        $words = [
            'heading' => $site->own('hero_title'), 'heading_en' => $site->own('hero_title_en'), 'note' => $site->own('hero_text'), 'note_en' => $site->own('hero_text_en'),
            'button_1' => $site->own('hero_button'), 'button_1_en' => $site->own('hero_button_en'), 'button_1_url' => '/admission', 'button_1_look' => 'gold',
            'button_2' => $site->own('hero_button_2'), 'button_2_en' => $site->own('hero_button_2_en'), 'button_2_url' => '/e-prospectus', 'button_2_look' => 'clear',
        ];
        $add = fn (array $slide) => DB::table('items')->insert($slide + $words + ['type' => 'slide', 'published_on' => today()->toDateString(), 'created_at' => now(), 'updated_at' => now()]);
        $line = fn (string $end) => collect([$site->own("admission_title$end"), $site->own("admission_batch$end")])->filter()->join(', ');
        $cut = fn (?string $text) => mb_substr((string) $text, 0, 255);

        $has = DB::table('items')->where('type', 'slide');
        $photos = (clone $has)->whereNull('deleted_at')->exists() ? collect() : Album::pictures(3);
        $has->update($words);
        $add(['title' => $cut($line('')), 'title_en' => $cut($line('_en')) ?: null, 'category' => 'ভর্তি', 'category_en' => 'Admission', 'image' => $site->raw('hero_image'), 'link' => '/admission', 'position' => 1]);
        foreach ($photos->values() as $n => $photo) {
            $add(['title' => (string) ($photo->caption ?: $photo->album->title), 'title_en' => $photo->caption_en ?: $photo->album->title_en, 'category' => 'ক্যাম্পাস', 'category_en' => 'Campus',
                'image' => $photo->path, 'link' => "/gallery/$photo->album_id", 'position' => $n + 2]);
        }
    }

    public function down(): void
    {
        Schema::table('items', function (Blueprint $table) {
            $table->dropColumn(['image_small', 'side', 'dark', 'heading', 'heading_en', 'note', 'note_en', 'show_heading', 'show_note', 'show_buttons', 'show_title',
                ...collect([1, 2, 3])->flatMap(fn ($n) => ["button_$n", "button_{$n}_en", "button_{$n}_url", "button_{$n}_look"])]);
        });
    }
};
