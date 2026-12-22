{{-- The pages of a paper, pictures and PDFs, one below the other. $page gives the address of a file. --}}
<div class="paper">
    @foreach ($paper->files as $file)
        <div class="pagefile" data-file="{{ $file->id }}">
            @if ($file->isPicture())<img src="{{ $page($file) }}" alt="{{ __('Page :n', ['n' => App\Support\Local::digits($loop->iteration)]) }}" loading="lazy">
            @else @include('learn.parts.pdf', ['src' => $page($file), 'place' => "p$file->id"])@endif
        </div>
    @endforeach
</div>
