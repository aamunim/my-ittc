<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One visit: from coming to the website, the LMS or the app until half an hour without a sign.
        Schema::create('trips', function (Blueprint $table) {
            $table->id();
            $table->string('place', 4); // web, lms, app
            $table->char('code', 40)->index(); // the phone or computer, as a code nobody can read back
            $table->string('person', 20)->nullable()->index(); // signed in: s12 a trainee, t3 a teacher
            $table->date('day')->index();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('seen_at')->nullable()->index();
            $table->unsignedInteger('seconds')->default(0); // only while it was in front
            $table->unsignedInteger('views')->default(0);
            $table->boolean('is_new'); // the first ever of this code
            $table->string('device', 10);
            $table->string('source', 80)->nullable();
            $table->index(['place', 'day']);
        });
        Schema::create('page_times', function (Blueprint $table) {
            $table->date('day');
            $table->string('page', 150);
            $table->unsignedInteger('n')->default(0);
            $table->unsignedInteger('seconds')->default(0);
            $table->primary(['day', 'page']);
        });
        // A draft for the owner to read: not on the site until it is switched on.
        if (! DB::table('pages')->where('slug', 'privacy-policy')->exists()) {
            DB::table('pages')->insert(['slug' => 'privacy-policy', 'title' => 'গোপনীয়তার নীতি', 'title_en' => 'Privacy Policy', 'is_published' => false, 'is_system' => true,
                'position' => 90, 'created_at' => now(), 'updated_at' => now()] + require database_path('privacy.php'));
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('page_times');
        Schema::dropIfExists('trips');
    }
};
