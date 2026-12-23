<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** The teachers' repository: what a teacher needs for each class of a subject. Trainees never see it. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('repo_lectures', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->constrained('learn_subjects');
            $table->unsignedInteger('position'); // its number: 1, 2, 3
            $table->string('title', 200)->nullable();
            $table->text('about')->nullable();
            $table->text('tip')->nullable(); // for the one who teaches it
            $table->timestamps();
        });
        Schema::create('repo_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lecture_id')->constrained('repo_lectures');
            $table->string('kind', 10); // Item::KINDS
            $table->string('title', 200);
            $table->string('link', 500)->nullable();
            $table->unsignedBigInteger('version_id')->nullable(); // the version in use
            $table->timestamps();
        });
        // A new file does not take the place of the old one: both stay, and either can be the one in use.
        Schema::create('repo_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('repo_items');
            $table->foreignId('file_id')->constrained('learn_files');
            $table->string('who', 150);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('repo_versions');
        Schema::dropIfExists('repo_items');
        Schema::dropIfExists('repo_lectures');
    }
};
