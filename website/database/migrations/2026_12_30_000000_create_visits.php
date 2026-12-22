<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // How often each page was opened on a day; the page "*" counts that day's visitors.
        Schema::create('visits', function (Blueprint $table) {
            $table->date('day');
            $table->string('page', 150);
            $table->unsignedInteger('n');
            $table->primary(['day', 'page']);
        });
        // Who came today, as a code nobody can read back. Gone the day after.
        Schema::create('visitors', function (Blueprint $table) {
            $table->char('code', 64)->primary();
            $table->date('day')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('visitors');
        Schema::dropIfExists('visits');
    }
};
