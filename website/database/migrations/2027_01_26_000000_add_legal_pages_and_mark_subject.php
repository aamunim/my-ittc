<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Set for one box of the marks of a subject; empty for a result changed after publishing.
        Schema::table('learn_mark_changes', fn (Blueprint $table) => $table->foreignId('subject_id')->nullable()->constrained('learn_subjects')->cascadeOnDelete());
        // Drafts for the owner to read: not on the site until they are switched on.
        foreach (['terms' => ['শর্তাবলি', 'Terms and Conditions', 91, 'terms'], 'refund-policy' => ['টাকা ফেরতের নীতি', 'Refund Policy', 92, 'refund']] as $slug => [$bn, $en, $position, $file]) {
            if (! DB::table('pages')->where('slug', $slug)->exists()) {
                DB::table('pages')->insert(['slug' => $slug, 'title' => $bn, 'title_en' => $en, 'is_published' => false, 'is_system' => true,
                    'position' => $position, 'created_at' => now(), 'updated_at' => now()] + require database_path("$file.php"));
            }
        }
    }

    public function down(): void
    {
        Schema::table('learn_mark_changes', fn (Blueprint $table) => $table->dropConstrainedForeignId('subject_id'));
    }
};
