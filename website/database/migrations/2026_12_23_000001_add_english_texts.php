<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** The English beside each text. The columns without _en keep the Bangla. */
return new class extends Migration
{
    private const COLUMNS = [
        'pages' => ['title_en', 'body_en'],
        'items' => ['title_en', 'category_en', 'author_en', 'body_en'],
        'people' => ['name_en', 'note_en'],
        'albums' => ['title_en'],
        'photos' => ['caption_en'],
        'links' => ['label_en'],
    ];

    public function up(): void
    {
        foreach (self::COLUMNS as $name => $columns) {
            Schema::table($name, function (Blueprint $table) use ($columns) {
                foreach ($columns as $column) {
                    match ($column) {
                        'body_en' => $table->mediumText($column)->nullable(),
                        'note_en' => $table->text($column)->nullable(),
                        'category_en' => $table->string($column, 80)->nullable(),
                        default => $table->string($column)->nullable(),
                    };
                }
            });
        }

        // Until now the English name's default did not depend on the Bangla one.
        $names = DB::table('settings')->whereIn('key', ['name', 'name_en'])->pluck('key');
        if ($names->all() === ['name']) {
            DB::table('settings')->insert(['key' => 'name_en', 'value' => "Ideal Teachers' Training College"]);
        }

        // The texts the site came with. Not where staff have written their own since.
        $english = require database_path('english.php');
        foreach ($english['pages'] as $slug => [$title, $body]) {
            DB::table('pages')->where('slug', $slug)->whereColumn('updated_at', 'created_at')->update(['title_en' => $title, 'body_en' => $body]);
        }
        // The import had put the prospectus itself on its page.
        $page = DB::table('pages')->where('slug', 'e-prospectus')->whereNull('title_en')->first();
        if ($page && preg_match('~^<p>কোর্স, নিয়ম আর ফি-র বিস্তারিত প্রসপেক্টাসে আছে।</p><p><a href="(site:/storage/[^"]+)">২০২৭ সালের প্রসপেক্টাস \(PDF\)</a></p>$~u', (string) $page->body, $m)) {
            [$title, $body] = $english['pages']['e-prospectus'];
            DB::table('pages')->where('id', $page->id)->update(['title_en' => $title, 'body_en' => $body.'<p><a href="'.$m[1].'">Prospectus 2027 (PDF)</a></p>']);
        }
        foreach ($english['titles'] as $bangla => $title) {
            DB::table('items')->where('title', $bangla)->update(['title_en' => $title]);
            DB::table('albums')->where('title', $bangla)->update(['title_en' => $title]);
        }
        foreach ($english['categories'] as $bangla => $category) {
            DB::table('items')->where('category', $bangla)->update(['category_en' => $category]);
        }
    }

    public function down(): void
    {
        foreach (self::COLUMNS as $name => $columns) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn($columns));
        }
    }
};
