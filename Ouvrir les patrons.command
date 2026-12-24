#!/usr/bin/perl
# Petit serveur local : ce Mac seulement (127.0.0.1), lecture seule.
# Fermer la fenêtre du Terminal l'arrête.
use strict;
use warnings;
use FindBin;
use IO::Socket::INET;

chdir $FindBin::Bin or die "Dossier introuvable\n";
$| = 1;
$SIG{CHLD} = 'IGNORE';
$SIG{PIPE} = 'IGNORE';

my %types = (
    html => 'text/html; charset=utf-8', css => 'text/css; charset=utf-8',
    js   => 'text/javascript', mjs => 'text/javascript',
    json => 'application/json; charset=utf-8', pdf => 'application/pdf',
    wasm => 'application/wasm', bcmap => 'application/octet-stream',
    pfb  => 'application/octet-stream', ttf => 'font/ttf', icc => 'application/octet-stream',
);

my ($serveur, $port);
for my $essai (8765 .. 8785) {
    $serveur = IO::Socket::INET->new(
        LocalAddr => '127.0.0.1', LocalPort => $essai, Proto => 'tcp', Listen => 64, ReuseAddr => 1,
    );
    if ($serveur) { $port = $essai; last; }
}
die "Impossible de démarrer : fermez les autres fenêtres du Terminal et réessayez.\n" unless $serveur;

my $url = "http://127.0.0.1:$port/";
print "\nLes patrons de Maman : $url\n";
print "Gardez cette fenêtre ouverte pendant la lecture. Fermez-la pour arrêter.\n\n";
system('open', $url) if $^O eq 'darwin';

while (1) {
    my $client = $serveur->accept or next;
    my $pid = fork;
    if (defined $pid && $pid == 0) {
        close $serveur;
        repondre($client);
        close $client;
        exit 0;
    }
    close $client;
}

sub erreur {
    my ($c, $statut) = @_;
    print $c "HTTP/1.1 $statut\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
}

sub repondre {
    my ($c) = @_;
    local $/ = "\r\n";
    alarm 30;
    my $demande = <$c>;
    return unless defined $demande;
    my %entetes;
    while (defined(my $ligne = <$c>)) {
        last if $ligne eq "\r\n";
        $entetes{lc $1} = $2 if $ligne =~ /^([^:]+):\s*(.*?)\s*$/;
    }
    alarm 0;
    my ($methode, $chemin) = $demande =~ m{^(GET|HEAD) /([^ ?]*)\S* HTTP/} or return erreur($c, '400 Bad Request');
    # Refuse les pages d'autres sites qui tenteraient de lire les fichiers.
    return erreur($c, '403 Forbidden')
        unless ($entetes{host} || '') =~ /^(?:127\.0\.0\.1|localhost):$port$/;

    $chemin =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
    $chemin = 'index.html' if $chemin eq '';
    return erreur($c, '404 Not Found') if $chemin =~ m{(?:^|/)\.|[\0\\]|//|^/};
    my ($ext) = $chemin =~ /\.([^.\/]+)$/;
    my $type = $types{lc($ext || '')};
    return erreur($c, '404 Not Found') unless $type && -f $chemin;
    open my $f, '<:raw', $chemin or return erreur($c, '404 Not Found');

    my $taille = -s $f;
    my ($debut, $fin, $statut) = (0, $taille - 1, '200 OK');
    my $plage = '';
    if (($entetes{range} || '') =~ /^bytes=(\d+)-(\d*)$/) {
        $debut = $1;
        $fin = $2 if length $2 && $2 < $fin;
        return erreur($c, '416 Range Not Satisfiable') if $debut > $fin;
        $statut = '206 Partial Content';
        $plage = "Content-Range: bytes $debut-$fin/$taille\r\n";
    }
    my $reste = $fin - $debut + 1;
    print $c "HTTP/1.1 $statut\r\nContent-Type: $type\r\nContent-Length: $reste\r\n${plage}"
        . "Accept-Ranges: bytes\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n"
        . "Connection: close\r\n\r\n";
    return if $methode eq 'HEAD';
    seek $f, $debut, 0;
    while ($reste > 0) {
        my $lu = read $f, my $bloc, $reste < 65536 ? $reste : 65536;
        last unless $lu;
        print $c $bloc or last;
        $reste -= $lu;
    }
}
