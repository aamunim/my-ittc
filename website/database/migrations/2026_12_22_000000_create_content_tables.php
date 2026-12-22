<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // What staff set on the settings pages; config/site.php holds the defaults.
        Schema::create('settings', function (Blueprint $table) {
            $table->string('key', 60)->primary();
            $table->text('value')->nullable();
        });

        Schema::create('pages', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 60)->unique();
            $table->string('menu', 20)->nullable();
            $table->string('title');
            $table->mediumText('body')->nullable();
            $table->boolean('is_system')->default(false);
            $table->boolean('is_published')->default(true);
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
        });

        // Notices, blog, publications, question bank, lesson plans, teaching aids, demos, videos.
        Schema::create('items', function (Blueprint $table) {
            $table->id();
            $table->string('type', 20);
            $table->string('title');
            $table->string('category', 80)->nullable();
            $table->string('author')->nullable();
            $table->mediumText('body')->nullable();
            $table->string('image')->nullable();
            $table->string('file')->nullable();
            $table->string('link', 500)->nullable();
            $table->boolean('is_urgent')->default(false);
            $table->boolean('is_pinned')->default(false);
            $table->boolean('is_published')->default(true);
            $table->date('published_on');
            $table->timestamps();
            $table->index(['type', 'is_published', 'published_on']);
        });

        // Trainee profiles, alumni, reviews.
        Schema::create('people', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20);
            $table->string('name');
            $table->string('session', 40)->nullable();
            $table->string('photo')->nullable();
            $table->text('note')->nullable();
            $table->unsignedTinyInteger('rating')->nullable();
            $table->string('link', 500)->nullable();
            $table->boolean('is_published')->default(true);
            $table->timestamps();
            $table->index(['kind', 'is_published', 'session']);
        });

        Schema::create('albums', function (Blueprint $table) {
            $table->id();
            $table->string('title');
            $table->date('held_on')->nullable();
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });

        Schema::create('photos', function (Blueprint $table) {
            $table->id();
            $table->foreignId('album_id')->constrained()->cascadeOnDelete();
            $table->string('path');
            $table->string('caption')->nullable();
            $table->timestamps();
        });

        // Extra menu links staff add in a hurry.
        Schema::create('links', function (Blueprint $table) {
            $table->id();
            $table->string('label', 60);
            $table->string('url', 500);
            $table->boolean('is_urgent')->default(false);
            $table->boolean('is_published')->default(true);
            $table->date('ends_on')->nullable();
            $table->timestamps();
        });

        // From the contact form.
        Schema::create('messages', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('contact');
            $table->text('body');
            $table->timestamps();
        });

        // Who changed what.
        Schema::create('activities', function (Blueprint $table) {
            $table->id();
            $table->string('staff_id', 40);
            $table->string('staff_name');
            $table->string('action', 40);
            $table->string('subject');
            $table->timestamp('created_at')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        foreach (['activities', 'messages', 'links', 'photos', 'albums', 'people', 'items', 'pages', 'settings'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
